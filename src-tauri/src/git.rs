use crate::workspace::{resolve_in_workspace, Workspace};
use base64::Engine;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum GitFileStatus {
    Modified,
    Added,
    Untracked,
    Conflict,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PorcelainEntry {
    pub path: String,
    pub status: GitFileStatus,
    pub staged: bool,
    pub unstaged: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitChange {
    pub path: String,
    pub status: GitFileStatus,
    pub staged: bool,
    pub unstaged: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlameLine {
    pub author: String,
    pub summary: String,
}

pub fn parse_porcelain(text: &str) -> Vec<PorcelainEntry> {
    let parts: Vec<&str> = text.split('\0').filter(|part| !part.is_empty()).collect();
    let mut changes = Vec::new();
    let mut index = 0;
    while index < parts.len() {
        let record = parts[index];
        index += 1;
        if record.len() < 4 {
            continue;
        }
        let status = &record[..2];
        let path = record[3..].to_string();
        if status.starts_with('R') || status.starts_with('C') {
            index += 1;
        }
        if let Some(kind) = classify(status) {
            let (staged, unstaged) = areas(status);
            changes.push(PorcelainEntry {
                path,
                status: kind,
                staged,
                unstaged,
            });
        }
    }
    changes
}

pub fn status(workspace: &Workspace) -> Result<Vec<GitChange>, String> {
    let Some(root) = workspace.root_path() else {
        return Ok(Vec::new());
    };
    if !root.join(".git").exists() {
        return Ok(Vec::new());
    }
    let Some(git) = find_git() else {
        return Ok(Vec::new());
    };
    let output = git_command(&git)
        .current_dir(&root)
        .args(["status", "--porcelain=v1", "-z", "-uall"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|err| err.to_string())?;
    if !output.status.success() {
        return Ok(Vec::new());
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let mut changes = Vec::new();
    for entry in parse_porcelain(&text) {
        let relative = entry.path.trim_end_matches(['/', '\\']);
        if relative.is_empty() {
            continue;
        }
        let absolute = root.join(relative);
        if resolve_in_workspace(&root, &absolute).is_err() {
            continue;
        }
        changes.push(GitChange {
            path: absolute.to_string_lossy().into_owned(),
            status: entry.status,
            staged: entry.staged,
            unstaged: entry.unstaged,
        });
    }
    Ok(changes)
}

pub fn diff(workspace: &Workspace, path: &Path) -> Result<String, String> {
    let Some(root) = workspace.root_path() else {
        return Err("No workspace open".to_string());
    };
    let resolved = resolve_in_workspace(&root, path)?;
    if !root.join(".git").exists() {
        return Ok(String::new());
    }
    let Some(git) = find_git() else {
        return Ok(String::new());
    };
    let relative = resolved.strip_prefix(&root).unwrap_or(resolved.as_path());
    let output = git_command(&git)
        .current_dir(&root)
        .args(["diff", "--no-ext-diff", "--"])
        .arg(relative)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|err| err.to_string())?;
    let text = String::from_utf8_lossy(&output.stdout).into_owned();
    if !text.trim().is_empty() {
        return Ok(text);
    }
    if std::fs::metadata(&resolved).map(|meta| meta.len()).unwrap_or(0) > 2_000_000 {
        return Ok(format!("--- /dev/null\n+++ {}\n(file is too large to show)\n", relative.display()));
    }
    let body = fs_read(&resolved);
    if body.is_empty() {
        return Ok(String::new());
    }
    let mut added = format!("--- /dev/null\n+++ {}\n", relative.display());
    for line in body.lines() {
        added.push('+');
        added.push_str(line);
        added.push('\n');
    }
    Ok(added)
}

fn fs_read(path: &Path) -> String {
    std::fs::read_to_string(path).unwrap_or_default()
}

pub fn stage(workspace: &Workspace, path: &Path) -> Result<(), String> {
    git_path(workspace, path, &["add", "--"])
}

pub fn unstage(workspace: &Workspace, path: &Path) -> Result<(), String> {
    git_path(workspace, path, &["restore", "--staged", "--"])
}

pub fn discard(workspace: &Workspace, path: &Path) -> Result<(), String> {
    git_path(
        workspace,
        path,
        &["restore", "--source=HEAD", "--worktree", "--staged", "--"],
    )
}

pub fn commit(workspace: &Workspace, message: &str) -> Result<(), String> {
    let message = message.trim();
    let output = if message.is_empty() {
        if !merging(workspace)? {
            return Err("commit message is empty".to_string());
        }
        git_output(workspace, &["commit", "--no-edit"])?
    } else {
        git_output(workspace, &["commit", "-m", message])?
    };
    if output.status.success() {
        return Ok(());
    }
    Err(command_error(&output))
}

pub fn blame(workspace: &Workspace, path: &Path, line: u32) -> Result<BlameLine, String> {
    let line = line.max(1);
    let range = format!("{line},{line}");
    let output = match git_path_output(workspace, path, &["blame", "-L", &range, "--porcelain", "--"]) {
        Ok(output) => output,
        Err(_) => {
            return Ok(BlameLine {
                author: String::new(),
                summary: String::new(),
            });
        }
    };
    if !output.status.success() {
        return Ok(BlameLine {
            author: String::new(),
            summary: String::new(),
        });
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let mut author = String::new();
    let mut summary = String::new();
    for record in text.lines() {
        if let Some(value) = record.strip_prefix("author ") {
            if author.is_empty() {
                author = value.to_string();
            }
        } else if let Some(value) = record.strip_prefix("summary ") {
            if summary.is_empty() {
                summary = value.to_string();
            }
        }
    }
    Ok(BlameLine { author, summary })
}

fn areas(status: &str) -> (bool, bool) {
    let bytes = status.as_bytes();
    let staged = bytes.first().is_some_and(|byte| *byte != b' ' && *byte != b'?');
    let unstaged = bytes.get(1).is_some_and(|byte| *byte != b' ' && *byte != b'?');
    (staged, unstaged)
}

fn git_path(workspace: &Workspace, path: &Path, prefix: &[&str]) -> Result<(), String> {
    let output = git_path_output(workspace, path, prefix)?;
    if output.status.success() {
        Ok(())
    } else {
        Err(command_error(&output))
    }
}

fn git_path_output(
    workspace: &Workspace,
    path: &Path,
    prefix: &[&str],
) -> Result<std::process::Output, String> {
    let root = workspace
        .root_path()
        .ok_or_else(|| "No workspace open".to_string())?;
    let resolved = resolve_in_workspace(&root, path)?;
    let relative = resolved.strip_prefix(&root).unwrap_or(resolved.as_path());
    let mut args: Vec<&str> = prefix.to_vec();
    let relative_text = relative.to_string_lossy().into_owned();
    args.push(&relative_text);
    git_output(workspace, &args)
}

fn git_command(git: &Path) -> Command {
    let mut command = Command::new(git);
    command.env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    command
}

fn git_output(workspace: &Workspace, args: &[&str]) -> Result<std::process::Output, String> {
    let root = workspace
        .root_path()
        .ok_or_else(|| "No workspace open".to_string())?;
    if !root.join(".git").exists() {
        return Err("not a git repository".to_string());
    }
    let git = find_git().ok_or_else(|| "git was not found".to_string())?;
    git_command(&git)
        .current_dir(&root)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|err| err.to_string())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitBranches {
    pub current: String,
    pub names: Vec<String>,
    pub ahead: u32,
    pub behind: u32,
    pub upstream: bool,
    pub merging: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitLogEntry {
    pub hash: String,
    pub summary: String,
    pub author: String,
}

pub fn allowed_branch(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('-')
        && !name.starts_with('/')
        && !name.ends_with('/')
        && !name.contains("..")
        && name
            .chars()
            .all(|char| char.is_ascii_alphanumeric() || matches!(char, '.' | '_' | '/' | '-'))
}

pub fn branches(workspace: &Workspace) -> Result<GitBranches, String> {
    let current = git_text(workspace, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    let listed = git_text(workspace, &["branch", "--list", "--format=%(refname:short)"])?;
    let names = listed
        .lines()
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(str::to_string)
        .collect();
    let (upstream, ahead, behind) = tracking(workspace);
    Ok(GitBranches {
        current: current.trim().to_string(),
        names,
        ahead,
        behind,
        upstream,
        merging: merging(workspace)?,
    })
}

pub fn create_branch(workspace: &Workspace, name: &str) -> Result<(), String> {
    if !allowed_branch(name) {
        return Err("branch name is not allowed".to_string());
    }
    let output = git_output(workspace, &["switch", "-c", name])?;
    if output.status.success() {
        Ok(())
    } else {
        Err(command_error(&output))
    }
}

pub fn delete_branch(workspace: &Workspace, name: &str) -> Result<(), String> {
    if !allowed_branch(name) {
        return Err("branch name is not allowed".to_string());
    }
    let current = git_text(workspace, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    if current.trim() == name {
        return Err("The current branch cannot be deleted.".to_string());
    }
    let output = git_output(workspace, &["branch", "-d", name])?;
    if output.status.success() {
        Ok(())
    } else {
        Err(command_error(&output))
    }
}

pub fn publish(workspace: &Workspace, login: Option<GitLogin>) -> Result<String, String> {
    let text = transfer(workspace, &["push", "-u", "origin", "HEAD"], login)?;
    Ok(if text.is_empty() { "published".to_string() } else { text })
}

pub fn abort_merge(workspace: &Workspace) -> Result<(), String> {
    let output = git_output(workspace, &["merge", "--abort"])?;
    if output.status.success() {
        Ok(())
    } else {
        Err(command_error(&output))
    }
}

fn merging(workspace: &Workspace) -> Result<bool, String> {
    let output = git_output(workspace, &["rev-parse", "-q", "--verify", "MERGE_HEAD"])?;
    Ok(output.status.success())
}

fn tracking(workspace: &Workspace) -> (bool, u32, u32) {
    if git_text(
        workspace,
        &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"],
    )
    .is_err()
    {
        return (false, 0, 0);
    }
    let Ok(text) = git_text(workspace, &["rev-list", "--left-right", "--count", "HEAD...@{upstream}"]) else {
        return (true, 0, 0);
    };
    let mut parts = text.split_whitespace();
    let ahead = parts.next().unwrap_or("0").parse().unwrap_or(0);
    let behind = parts.next().unwrap_or("0").parse().unwrap_or(0);
    (true, ahead, behind)
}

pub fn checkout(workspace: &Workspace, name: &str) -> Result<(), String> {
    if !allowed_branch(name) {
        return Err("branch name is not allowed".to_string());
    }
    let output = git_output(workspace, &["switch", name])?;
    if output.status.success() {
        Ok(())
    } else {
        Err(command_error(&output))
    }
}

pub fn log(workspace: &Workspace) -> Result<Vec<GitLogEntry>, String> {
    let text = git_text(workspace, &["log", "-n", "30", "--pretty=format:%h%x09%s%x09%an"])?;
    let mut entries = Vec::new();
    for line in text.lines() {
        let mut parts = line.splitn(3, '\t');
        let Some(hash) = parts.next() else { continue };
        let Some(summary) = parts.next() else { continue };
        let author = parts.next().unwrap_or("");
        if hash.is_empty() {
            continue;
        }
        entries.push(GitLogEntry {
            hash: hash.to_string(),
            summary: summary.to_string(),
            author: author.to_string(),
        });
    }
    Ok(entries)
}

pub struct GitLogin {
    pub username: String,
    pub secret: String,
    pub remember: bool,
}

pub fn push(workspace: &Workspace, login: Option<GitLogin>) -> Result<String, String> {
    transfer(workspace, &["push"], login)
}

pub fn pull(workspace: &Workspace, login: Option<GitLogin>) -> Result<String, String> {
    transfer(workspace, &["pull"], login)
}

pub fn file_at_head(workspace: &Workspace, path: &Path) -> Result<String, String> {
    show_object(workspace, path, "HEAD:")
}

pub fn file_at_index(workspace: &Workspace, path: &Path) -> Result<String, String> {
    show_object(workspace, path, ":")
}

fn show_object(workspace: &Workspace, path: &Path, prefix: &str) -> Result<String, String> {
    let root = workspace
        .root_path()
        .ok_or_else(|| "No workspace open".to_string())?;
    let resolved = resolve_in_workspace(&root, path)?;
    let relative = resolved.strip_prefix(&root).unwrap_or(resolved.as_path());
    let spec = format!(
        "{prefix}{}",
        relative.to_string_lossy().replace('\\', "/")
    );
    let output = git_output(workspace, &["show", spec.as_str()])?;
    if !output.status.success() {
        return Ok(String::new());
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

pub fn merge(workspace: &Workspace, name: &str) -> Result<String, String> {
    if !allowed_branch(name) {
        return Err("branch name is not allowed".to_string());
    }
    let current = git_text(workspace, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    if current.trim() == name {
        return Err("The current branch cannot be merged into itself.".to_string());
    }
    let output = git_output(workspace, &["merge", name])?;
    let text = command_text(&output);
    if output.status.success() {
        Ok(if text.is_empty() { format!("Merged {name}") } else { text })
    } else {
        Err(command_error(&output))
    }
}

pub fn take_side(workspace: &Workspace, path: &Path, side: &str) -> Result<(), String> {
    let source = match side {
        "ours" | "theirs" => side,
        _ => return Err("side is not allowed".to_string()),
    };
    git_path(
        workspace,
        path,
        &["restore", "--source", source, "--worktree", "--staged", "--"],
    )
}

pub fn fetch(workspace: &Workspace, login: Option<GitLogin>) -> Result<String, String> {
    transfer(workspace, &["fetch"], login)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStash {
    pub id: String,
    pub summary: String,
}

pub fn stash(workspace: &Workspace) -> Result<String, String> {
    let output = git_output(workspace, &["stash", "push", "--include-untracked"])?;
    let text = command_text(&output);
    if output.status.success() {
        Ok(if text.is_empty() { "Stashed".to_string() } else { text })
    } else {
        Err(command_error(&output))
    }
}

pub fn stash_list(workspace: &Workspace) -> Result<Vec<GitStash>, String> {
    let text = git_text(workspace, &["stash", "list", "--pretty=format:%gd%x09%s"])?;
    let mut entries = Vec::new();
    for line in text.lines() {
        let mut parts = line.splitn(2, '\t');
        let Some(id) = parts.next().map(str::trim) else { continue };
        if !allowed_stash(id) {
            continue;
        }
        let summary = parts.next().unwrap_or("").trim();
        entries.push(GitStash {
            id: id.to_string(),
            summary: if summary.is_empty() { id.to_string() } else { summary.to_string() },
        });
    }
    Ok(entries)
}

pub fn stash_pop(workspace: &Workspace, name: &str) -> Result<String, String> {
    if !allowed_stash(name) {
        return Err("stash name is not allowed".to_string());
    }
    let output = git_output(workspace, &["stash", "pop", name])?;
    let text = command_text(&output);
    if output.status.success() {
        Ok(if text.is_empty() { "Restored stash".to_string() } else { text })
    } else {
        Err(command_error(&output))
    }
}

pub fn allowed_stash(name: &str) -> bool {
    let Some(rest) = name.strip_prefix("stash@{") else {
        return false;
    };
    let Some(index) = rest.strip_suffix('}') else {
        return false;
    };
    !index.is_empty() && index.chars().all(|char| char.is_ascii_digit())
}

fn transfer(workspace: &Workspace, args: &[&str], login: Option<GitLogin>) -> Result<String, String> {
    let output = network(workspace, args, login.as_ref())?;
    let text = command_text(&output);
    if output.status.success() {
        if let Some(login) = login.as_ref().filter(|login| login.remember) {
            let _ = store_login(workspace, login);
        }
        Ok(text)
    } else {
        let message = if text.is_empty() { "git failed".to_string() } else { text };
        if auth_failure(&message) {
            let _ = forget_login(workspace);
        }
        Err(message)
    }
}

fn network(workspace: &Workspace, args: &[&str], login: Option<&GitLogin>) -> Result<std::process::Output, String> {
    let mut command = git_command_in(workspace)?;
    command.env("GCM_INTERACTIVE", "never");
    if let Some(login) = login {
        apply_basic_auth(&mut command, workspace, login)?;
    }
    command.args(args).output().map_err(|err| err.to_string())
}

fn apply_basic_auth(command: &mut Command, workspace: &Workspace, login: &GitLogin) -> Result<(), String> {
    let username = login.username.trim();
    if username.is_empty() || login.secret.is_empty() {
        return Err("Enter a username and a password or token.".to_string());
    }
    if username.contains(['\n', '\r']) || login.secret.contains(['\n', '\r']) {
        return Err("The username or password is not allowed.".to_string());
    }
    let Some((protocol, host)) = origin_host(workspace)? else {
        return Err("This remote uses SSH. A password cannot sign in to it. Use an HTTPS remote, or set up an SSH key.".to_string());
    };
    command.arg("-c").arg("credential.helper=");
    let token = base64::engine::general_purpose::STANDARD.encode(format!("{username}:{}", login.secret));
    let header = format!("Authorization: Basic {token}");
    command
        .env("GIT_CONFIG_COUNT", "2")
        .env("GIT_CONFIG_KEY_0", "credential.helper")
        .env("GIT_CONFIG_VALUE_0", "")
        .env("GIT_CONFIG_KEY_1", format!("http.{protocol}://{host}/.extraHeader"))
        .env("GIT_CONFIG_VALUE_1", header);
    Ok(())
}

fn store_login(workspace: &Workspace, login: &GitLogin) -> Result<(), String> {
    let Some((protocol, host)) = origin_host(workspace)? else {
        return Ok(());
    };
    let username = login.username.trim();
    credential_action(
        workspace,
        "approve",
        &format!("protocol={protocol}\nhost={host}\nusername={username}\npassword={}\n\n", login.secret),
    )
}

fn forget_login(workspace: &Workspace) -> Result<(), String> {
    let Some((protocol, host)) = origin_host(workspace)? else {
        return Ok(());
    };
    credential_action(workspace, "reject", &format!("protocol={protocol}\nhost={host}\n\n"))
}

fn origin_host(workspace: &Workspace) -> Result<Option<(String, String)>, String> {
    let url = git_text(workspace, &["remote", "get-url", "origin"])?;
    Ok(https_remote(url.trim()).map(|(protocol, host)| (protocol.to_string(), host.to_string())))
}

fn credential_action(workspace: &Workspace, action: &str, body: &str) -> Result<(), String> {
    let mut child = git_command_in(workspace)?
        .stdin(Stdio::piped())
        .args(["credential", action])
        .spawn()
        .map_err(|err| err.to_string())?;
    if let Some(mut stdin) = child.stdin.take() {
        use std::io::Write;
        let _ = stdin.write_all(body.as_bytes());
    }
    let _ = child.wait();
    Ok(())
}

fn auth_failure(text: &str) -> bool {
    let text = text.to_ascii_lowercase();
    [
        "authentication failed",
        "could not read username",
        "could not read password",
        "terminal prompts disabled",
        "invalid username or token",
        "invalid username or password",
        "password authentication was removed",
        "authentication required",
        "user cancelled dialog",
        "interactivity has been disabled",
        "failed to execute prompt script",
        "authorization failed",
        "bad credentials",
        "http basic: access denied",
        "returned error: 401",
    ]
    .iter()
    .any(|marker| text.contains(marker))
}

fn https_remote(url: &str) -> Option<(&str, &str)> {
    let (protocol, rest) = if let Some(rest) = url.strip_prefix("https://") {
        ("https", rest)
    } else if let Some(rest) = url.strip_prefix("http://") {
        ("http", rest)
    } else {
        return None;
    };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    let host = host.split('@').next_back().unwrap_or("");
    if host.is_empty() {
        None
    } else {
        Some((protocol, host))
    }
}

fn git_command_in(workspace: &Workspace) -> Result<Command, String> {
    let root = workspace
        .root_path()
        .ok_or_else(|| "No workspace open".to_string())?;
    if !root.join(".git").exists() {
        return Err("not a git repository".to_string());
    }
    let git = find_git().ok_or_else(|| "git was not found".to_string())?;
    let mut command = git_command(&git);
    command
        .current_dir(&root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    Ok(command)
}

fn git_text(workspace: &Workspace, args: &[&str]) -> Result<String, String> {
    let output = git_output(workspace, args)?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        Err(command_error(&output))
    }
}

fn command_text(output: &std::process::Output) -> String {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if !stderr.is_empty() && !stdout.is_empty() {
        format!("{stdout}\n{stderr}")
    } else if !stderr.is_empty() {
        stderr
    } else {
        stdout
    }
}

fn command_error(output: &std::process::Output) -> String {
    let text = command_text(output);
    if text.is_empty() {
        "git failed".to_string()
    } else {
        text
    }
}

fn unmerged(status: &str) -> bool {
    let bytes = status.as_bytes();
    let Some(left) = bytes.first().copied() else {
        return false;
    };
    let Some(right) = bytes.get(1).copied() else {
        return false;
    };
    matches!(
        (left, right),
        (b'U', b'U')
            | (b'A', b'A')
            | (b'A', b'U')
            | (b'U', b'A')
            | (b'D', b'U')
            | (b'U', b'D')
            | (b'D', b'D')
    )
}

fn classify(status: &str) -> Option<GitFileStatus> {
    if status == "??" {
        Some(GitFileStatus::Untracked)
    } else if unmerged(status) {
        Some(GitFileStatus::Conflict)
    } else if status.contains('A') {
        Some(GitFileStatus::Added)
    } else if status.starts_with('R')
        || status.starts_with('C')
        || status.contains('M')
        || status.contains('D')
        || status.contains('T')
        || status.contains('U')
    {
        Some(GitFileStatus::Modified)
    } else {
        None
    }
}

fn find_git() -> Option<PathBuf> {
    let names = if cfg!(windows) {
        ["git.exe", "git"]
    } else {
        ["git", "git"]
    };
    for name in names {
        if let Some(path) = search_path(name) {
            return Some(path);
        }
    }
    None
}

fn search_path(file_name: &str) -> Option<PathBuf> {
    let paths = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&paths) {
        let candidate = dir.join(file_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}
