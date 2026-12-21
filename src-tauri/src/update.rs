use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const RELEASES_URL: &str = "https://api.github.com/repos/avitldgotlocked/Quark/releases/latest";
const EVENT: &str = "update-progress";
const CURRENT: &str = env!("CARGO_PKG_VERSION");

static INSTALLING: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum UpdateKind {
    Nsis,
    Deb,
    Rpm,
    AppImage,
    Manual,
}

impl UpdateKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Nsis => "nsis",
            Self::Deb => "deb",
            Self::Rpm => "rpm",
            Self::AppImage => "appimage",
            Self::Manual => "manual",
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateOffer {
    pub current: String,
    pub latest: String,
    pub notes: String,
    pub manual: bool,
    pub kind: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    stage: String,
    received: u64,
    total: u64,
    message: String,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    body: Option<String>,
    assets: Vec<ReleaseAsset>,
}

#[derive(Clone, Deserialize)]
struct ReleaseAsset {
    name: String,
    browser_download_url: String,
    size: u64,
    #[serde(default)]
    digest: Option<String>,
}

const DOWNLOAD_PREFIX: &str = "https://github.com/avitldgotlocked/Quark/releases/download/";

#[tauri::command]
pub async fn update_check() -> Result<Option<UpdateOffer>, String> {
    blocking(check_for_update).await
}

#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    blocking(move || install_update(app)).await
}

pub async fn blocking<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|err| format!("background task failed: {err}"))?
}

fn check_for_update() -> Result<Option<UpdateOffer>, String> {
    let release = fetch_release()?;
    let latest = release.tag_name.trim().trim_start_matches('v').to_string();
    if !is_newer(&latest, CURRENT) {
        return Ok(None);
    }
    let kind = installed_kind();
    if kind != UpdateKind::Manual && pick_asset(&release.assets, kind).is_none() {
        return Err(format!("The {latest} release has no {} package.", kind.as_str()));
    }
    Ok(Some(UpdateOffer {
        current: CURRENT.to_string(),
        latest,
        notes: release.body.unwrap_or_default(),
        manual: kind == UpdateKind::Manual,
        kind: kind.as_str().to_string(),
    }))
}

fn install_update(app: AppHandle) -> Result<(), String> {
    if INSTALLING.swap(true, Ordering::SeqCst) {
        return Err("An update is already running.".to_string());
    }
    let result = install_latest(&app);
    if result.is_err() {
        INSTALLING.store(false, Ordering::SeqCst);
    }
    result
}

fn install_latest(app: &AppHandle) -> Result<(), String> {
    let release = fetch_release()?;
    let latest = release.tag_name.trim().trim_start_matches('v').to_string();
    if !is_newer(&latest, CURRENT) {
        return Err("Quark is already up to date.".to_string());
    }
    let kind = installed_kind();
    if kind == UpdateKind::Manual {
        return Err("This copy is updated from source.".to_string());
    }
    let asset = pick_asset(&release.assets, kind)
        .ok_or_else(|| format!("The {latest} release has no {} package.", kind.as_str()))?;
    let path = download(app, &asset)?;
    emit(app, "install", 0, 0, "Installing");
    match kind {
        UpdateKind::Nsis => install_windows(app, &path),
        UpdateKind::Deb => install_package(app, "dpkg", &["-i", &path_text(&path)], installed_binary()),
        UpdateKind::Rpm => install_rpm(app, &path),
        UpdateKind::AppImage => install_appimage(app, &path),
        UpdateKind::Manual => Err("This copy is updated from source.".to_string()),
    }
}

fn fetch_release() -> Result<Release, String> {
    let client = http_client()?;
    let response = client
        .get(RELEASES_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .map_err(|err| format!("Could not reach GitHub: {err}"))?;
    if !response.status().is_success() {
        return Err(format!("GitHub returned {}", response.status()));
    }
    response
        .json()
        .map_err(|err| format!("Could not read the GitHub release: {err}"))
}

fn download(app: &AppHandle, asset: &ReleaseAsset) -> Result<PathBuf, String> {
    if !asset.browser_download_url.starts_with(DOWNLOAD_PREFIX) {
        return Err("The update download is not from Quark's GitHub releases.".to_string());
    }
    let expected = asset
        .digest
        .as_deref()
        .and_then(|digest| digest.strip_prefix("sha256:"))
        .map(str::to_ascii_lowercase);
    let name = sanitize_name(&asset.name);
    let destination = private_dir()?.join(&name);
    let client = http_client()?;
    let mut response = client
        .get(&asset.browser_download_url)
        .send()
        .map_err(|err| format!("Could not download the update: {err}"))?;
    if !response.status().is_success() {
        return Err(format!("Download failed ({})", response.status()));
    }
    let total = response.content_length().unwrap_or(asset.size);
    let mut file = File::create(&destination).map_err(|err| err.to_string())?;
    let mut hasher = Sha256::new();
    let mut received = 0u64;
    let mut buffer = [0u8; 64 * 1024];
    emit(app, "download", 0, total, "Downloading");
    loop {
        let count = response.read(&mut buffer).map_err(|err| err.to_string())?;
        if count == 0 {
            break;
        }
        file.write_all(&buffer[..count]).map_err(|err| err.to_string())?;
        hasher.update(&buffer[..count]);
        received += count as u64;
        emit(app, "download", received, total, "Downloading");
    }
    file.flush().map_err(|err| err.to_string())?;
    if let Some(expected) = expected {
        let actual: String = hasher.finalize().iter().map(|byte| format!("{byte:02x}")).collect();
        if actual != expected {
            let _ = fs::remove_file(&destination);
            return Err("The downloaded update does not match its checksum.".to_string());
        }
    }
    emit(app, "download", total.max(received), total.max(received), "Downloading");
    Ok(destination)
}

fn private_dir() -> Result<PathBuf, String> {
    let base = std::env::temp_dir();
    for attempt in 0..16u32 {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        let seed = format!("{}-{nanos}-{attempt}", std::process::id());
        let tag: String = Sha256::digest(seed.as_bytes()).iter().take(12).map(|byte| format!("{byte:02x}")).collect();
        let dir = base.join(format!("quark-update-{tag}"));
        #[cfg(unix)]
        let created = {
            use std::os::unix::fs::DirBuilderExt;
            fs::DirBuilder::new().mode(0o700).create(&dir)
        };
        #[cfg(not(unix))]
        let created = fs::create_dir(&dir);
        match created {
            Ok(()) => return Ok(dir),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error.to_string()),
        }
    }
    Err("Could not create a folder for the update.".to_string())
}

fn install_windows(app: &AppHandle, setup: &Path) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|err| err.to_string())?;
    let script = std::env::temp_dir().join("quark-update.cmd");
    let body = format!(
        "@echo off\r\n\
         :loop\r\n\
         tasklist /FI \"PID eq {pid}\" 2>nul | find \"{pid}\" >nul\r\n\
         if not errorlevel 1 (\r\n\
           ping -n 2 127.0.0.1 >nul\r\n\
           goto loop\r\n\
         )\r\n\
         ping -n 3 127.0.0.1 >nul\r\n\
         \"{setup}\" /S /UPDATE\r\n\
         start \"\" \"{app}\"\r\n\
         del \"%~f0\"\r\n",
        pid = std::process::id(),
        setup = path_text(setup),
        app = path_text(&exe),
    );
    fs::write(&script, body).map_err(|err| err.to_string())?;
    emit(app, "restart", 0, 0, "Restarting");
    let mut command = hidden("cmd.exe");
    command
        .args(["/D", "/C", "start", "", "/MIN"])
        .arg(&script)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000 | 0x00000200 | 0x01000000);
    }
    command
        .spawn()
        .map_err(|err| format!("Could not start the installer: {err}"))?;
    std::thread::sleep(Duration::from_millis(400));
    std::process::exit(0);
}

fn install_rpm(app: &AppHandle, package: &Path) -> Result<(), String> {
    let path = path_text(package);
    if command_exists("dnf") {
        install_package(app, "dnf", &["install", "-y", &path], installed_binary())
    } else {
        install_package(app, "rpm", &["-U", &path], installed_binary())
    }
}

fn install_package(app: &AppHandle, program: &str, args: &[&str], relaunch: PathBuf) -> Result<(), String> {
    emit(app, "permission", 0, 0, "Waiting for permission");
    let mut command = hidden("pkexec");
    command.arg(program).args(args);
    let output = command
        .stdin(Stdio::null())
        .output()
        .map_err(|_| "Could not start the system password prompt.".to_string())?;
    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr);
        let detail = detail.trim();
        if output.status.code() == Some(126) || detail.is_empty() {
            return Err("The update was cancelled.".to_string());
        }
        return Err(detail.to_string());
    }
    relaunch_and_exit(app, &relaunch)
}

fn install_appimage(app: &AppHandle, download: &Path) -> Result<(), String> {
    let target = std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .filter(|path| path.is_file())
        .ok_or_else(|| "This is not running as an AppImage.".to_string())?;
    let script = private_dir()?.join("quark-update.sh");
    let body = format!(
        "#!/bin/sh\n\
         while kill -0 {pid} 2>/dev/null; do\n\
           sleep 0.2\n\
         done\n\
         sleep 0.3\n\
         cp -f {download} {target} || exit 1\n\
         chmod 755 {target}\n\
         rm -f {download}\n\
         rm -f {script}\n\
         {target} >/dev/null 2>&1 &\n",
        pid = std::process::id(),
        download = shell_quote(download),
        target = shell_quote(&target),
        script = shell_quote(&script),
    );
    fs::write(&script, body).map_err(|err| err.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&script, fs::Permissions::from_mode(0o755));
    }
    emit(app, "restart", 0, 0, "Restarting");
    let mut command = hidden("sh");
    command
        .arg(&script)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    command
        .spawn()
        .map_err(|err| format!("Could not start the AppImage update: {err}"))?;
    std::thread::sleep(Duration::from_millis(400));
    std::process::exit(0);
}

fn relaunch_and_exit(app: &AppHandle, program: &Path) -> Result<(), String> {
    emit(app, "restart", 0, 0, "Restarting");
    let mut command = hidden(program);
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|err| format!("Could not restart Quark: {err}"))?;
    std::thread::sleep(Duration::from_millis(400));
    app.exit(0);
    Ok(())
}

fn installed_binary() -> PathBuf {
    std::env::current_exe().unwrap_or_else(|_| PathBuf::from("/usr/bin/quark"))
}

fn installed_kind() -> UpdateKind {
    if cfg!(windows) {
        return UpdateKind::Nsis;
    }
    if std::env::var_os("APPIMAGE").is_some_and(|value| Path::new(&value).is_file()) {
        return UpdateKind::AppImage;
    }
    let Ok(exe) = std::env::current_exe() else {
        return UpdateKind::Manual;
    };
    let text = path_text(&exe);
    if package_owns("dpkg", &["-S", &text]) {
        return UpdateKind::Deb;
    }
    if package_owns("rpm", &["-qf", &text]) {
        return UpdateKind::Rpm;
    }
    if exe.starts_with("/usr/local") || exe.starts_with("/home") || exe.starts_with("/opt") {
        return UpdateKind::Manual;
    }
    match linux_family() {
        Some("deb") => UpdateKind::Deb,
        Some("rpm") => UpdateKind::Rpm,
        _ => UpdateKind::Manual,
    }
}

fn linux_family() -> Option<&'static str> {
    let text = fs::read_to_string("/etc/os-release").unwrap_or_default();
    let mut id = String::new();
    let mut like = String::new();
    for line in text.lines() {
        let line = line.trim();
        if let Some(value) = line.strip_prefix("ID=") {
            id = value.trim_matches('"').to_ascii_lowercase();
        } else if let Some(value) = line.strip_prefix("ID_LIKE=") {
            like = value.trim_matches('"').to_ascii_lowercase();
        }
    }
    let tokens = format!("{id} {like}");
    if tokens.split_whitespace().any(|token| token == "debian" || token == "ubuntu") {
        return Some("deb");
    }
    if tokens
        .split_whitespace()
        .any(|token| matches!(token, "fedora" | "rhel" | "centos" | "rocky" | "almalinux"))
    {
        return Some("rpm");
    }
    None
}

fn package_owns(program: &str, args: &[&str]) -> bool {
    hidden(program)
        .args(args)
        .stdin(Stdio::null())
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
}

fn command_exists(name: &str) -> bool {
    hidden(name)
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
}

fn pick_asset(assets: &[ReleaseAsset], kind: UpdateKind) -> Option<ReleaseAsset> {
    assets.iter().find(|asset| asset_matches(&asset.name, kind)).cloned()
}

fn asset_matches(name: &str, kind: UpdateKind) -> bool {
    let name = name.to_ascii_lowercase();
    match kind {
        UpdateKind::Nsis => name.ends_with(".exe") && name.contains("setup"),
        UpdateKind::Deb => name.ends_with(".deb"),
        UpdateKind::Rpm => name.ends_with(".rpm"),
        UpdateKind::AppImage => name.ends_with(".appimage"),
        UpdateKind::Manual => false,
    }
}

fn is_newer(latest: &str, current: &str) -> bool {
    version_parts(latest) > version_parts(current)
}

fn version_parts(text: &str) -> Vec<u64> {
    text.trim()
        .trim_start_matches('v')
        .split('.')
        .map(|part| {
            part.chars()
                .take_while(|char| char.is_ascii_digit())
                .collect::<String>()
                .parse()
                .unwrap_or(0)
        })
        .collect()
}

fn sanitize_name(name: &str) -> String {
    let name = name
        .chars()
        .map(|char| if char.is_ascii_alphanumeric() || matches!(char, '.' | '-' | '_') { char } else { '_' })
        .collect::<String>();
    if name.is_empty() { "quark-update.bin".to_string() } else { name }
}

fn shell_quote(path: &Path) -> String {
    format!("'{}'", path.to_string_lossy().replace('\'', "'\\''"))
}

fn path_text(path: &Path) -> String {
    path.to_string_lossy().replace('"', "")
}

fn http_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .user_agent("Quark")
        .connect_timeout(Duration::from_secs(20))
        .build()
        .map_err(|err| err.to_string())
}

fn emit(app: &AppHandle, stage: &str, received: u64, total: u64, message: &str) {
    let _ = app.emit(
        EVENT,
        UpdateProgress {
            stage: stage.to_string(),
            received,
            total,
            message: message.to_string(),
        },
    );
}

fn hidden(program: impl AsRef<std::ffi::OsStr>) -> Command {
    #[cfg_attr(not(windows), allow(unused_mut))]
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    command
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shell_quote_is_literal() {
        assert_eq!(shell_quote(Path::new("/tmp/a b")), "'/tmp/a b'");
        assert_eq!(shell_quote(Path::new("/tmp/$(x)`y`")), "'/tmp/$(x)`y`'");
        assert_eq!(shell_quote(Path::new("/tmp/it's")), "'/tmp/it'\\''s'");
    }
}
