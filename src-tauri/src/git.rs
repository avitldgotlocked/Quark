use crate::workspace::{resolve_in_workspace, Workspace};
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
        .args(["status", "--porcelain=v1", "-z"])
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
        let relative = entry.path.clone();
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
    if message.trim().is_empty() {
        return Err("commit message is empty".to_string());
    }
    let output = git_output(workspace, &["commit", "-m", message])?;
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
    Ok(GitBranches {
        current: current.trim().to_string(),
        names,
    })
}

pub fn checkout(workspace: &Workspace, name: &str) -> Result<(), String> {
    if !allowed_branch(name) {
        return Err("branch name is not allowed".to_string());
    }
    let output = git_output(workspace, &["checkout", name])?;
    if output.status.success() {
        Ok(())
    } else {
        Err(command_text(&output))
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

pub fn push(workspace: &Workspace) -> Result<String, String> {
    transfer(workspace, "push")
}

pub fn pull(workspace: &Workspace) -> Result<String, String> {
    transfer(workspace, "pull")
}

pub fn file_at_head(workspace: &Workspace, path: &Path) -> Result<String, String> {
    let root = workspace
        .root_path()
        .ok_or_else(|| "No workspace open".to_string())?;
    let resolved = resolve_in_workspace(&root, path)?;
    let relative = resolved.strip_prefix(&root).unwrap_or(resolved.as_path());
    let spec = format!("HEAD:{}", relative.to_string_lossy().replace('\\', "/"));
    let output = git_output(workspace, &["show", spec.as_str()])?;
    if !output.status.success() {
        return Ok(String::new());
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn transfer(workspace: &Workspace, action: &str) -> Result<String, String> {
    let output = git_output(workspace, &[action])?;
    let text = command_text(&output);
    if output.status.success() {
        Ok(if text.is_empty() { format!("{action} finished") } else { text })
    } else {
        Err(text)
    }
}

fn git_text(workspace: &Workspace, args: &[&str]) -> Result<String, String> {
    let output = git_output(workspace, args)?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        Err(command_text(&output))
    }
}

fn command_text(output: &std::process::Output) -> String {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if !stderr.is_empty() && !stdout.is_empty() {
        format!("{stdout}\n{stderr}")
    } else if !stderr.is_empty() {
        stderr
    } else if !stdout.is_empty() {
        stdout
    } else {
        "git failed".to_string()
    }
}

fn command_error(output: &std::process::Output) -> String {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if stderr.is_empty() {
        "git failed".to_string()
    } else {
        stderr
    }
}

fn classify(status: &str) -> Option<GitFileStatus> {
    if status == "??" {
        Some(GitFileStatus::Untracked)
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
