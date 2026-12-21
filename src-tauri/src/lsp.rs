use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const DIAGNOSTICS_EVENT: &str = "lsp-diagnostics";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LspDiagnostic {
    pub line: u32,
    pub character: u32,
    pub end_line: u32,
    pub end_character: u32,
    pub message: String,
    pub severity: u32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DiagnosticsPayload {
    path: String,
    diagnostics: Vec<LspDiagnostic>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LspOpenResult {
    pub available: bool,
}

struct LspSession {
    child: Child,
    stdin: Arc<Mutex<ChildStdin>>,
    pending: Arc<Mutex<HashMap<i64, mpsc::Sender<Value>>>>,
    next_id: Arc<AtomicI64>,
    ready: mpsc::Receiver<Result<(), String>>,
}

#[derive(Clone)]
pub struct LspHandle {
    stdin: Arc<Mutex<ChildStdin>>,
    pending: Arc<Mutex<HashMap<i64, mpsc::Sender<Value>>>>,
    next_id: Arc<AtomicI64>,
}

pub struct LspManager {
    sessions: HashMap<String, LspSession>,
    versions: Mutex<HashMap<String, i64>>,
}

impl LspManager {
    pub fn new() -> Self {
        Self {
            sessions: HashMap::new(),
            versions: Mutex::new(HashMap::new()),
        }
    }

    pub fn shutdown(&mut self) {
        for (_, mut session) in self.sessions.drain() {
            let _ = session.child.kill();
            let _ = session.child.wait();
        }
        if let Ok(mut versions) = self.versions.lock() {
            versions.clear();
        }
    }

    pub fn open(
        &mut self,
        app: &AppHandle,
        root: &Path,
        path: &str,
        language: &str,
        text: &str,
        version: i64,
    ) -> Result<LspOpenResult, String> {
        let server = server_key(language)?;
        let program = match resolve_server(server) {
            Ok(program) => program,
            Err(error) if error.contains("not found") => {
                return Ok(LspOpenResult { available: false });
            }
            Err(error) => return Err(error),
        };
        if let Some(session) = self.sessions.get_mut(server) {
            if matches!(session.child.try_wait(), Ok(Some(_))) {
                if let Some(mut dead) = self.sessions.remove(server) {
                    let _ = dead.child.wait();
                }
                if let Ok(mut versions) = self.versions.lock() {
                    versions.clear();
                }
            }
        }
        if !self.sessions.contains_key(server) {
            let session = spawn_session(app, root, server, &program)?;
            if let Err(error) = wait_ready(&session) {
                let mut session = session;
                let _ = session.child.kill();
                let _ = session.child.wait();
                return Err(error);
            }
            self.sessions.insert(server.to_string(), session);
        }
        let session = self.sessions.get(server).expect("session was inserted");
        if let Ok(mut versions) = self.versions.lock() {
            versions.insert(path.to_string(), version);
        }
        send_notification(
            &session.stdin,
            "textDocument/didOpen",
            json!({
                "textDocument": {
                    "uri": path_to_uri(Path::new(path)),
                    "languageId": language_id(language),
                    "version": version,
                    "text": text,
                }
            }),
        )?;
        Ok(LspOpenResult { available: true })
    }

    pub fn change(
        &self,
        path: &str,
        language: &str,
        text: &str,
        version: i64,
    ) -> Result<(), String> {
        let Some(session) = self.sessions.get(server_key(language)?) else {
            return Ok(());
        };
        if let Ok(mut versions) = self.versions.lock() {
            let latest = versions.entry(path.to_string()).or_insert(0);
            if version <= *latest {
                return Ok(());
            }
            *latest = version;
        }
        send_notification(
            &session.stdin,
            "textDocument/didChange",
            json!({
                "textDocument": { "uri": path_to_uri(Path::new(path)), "version": version },
                "contentChanges": [{ "text": text }]
            }),
        )
    }

    pub fn save(&self, path: &str, language: &str, text: &str) -> Result<(), String> {
        let Some(session) = self.sessions.get(server_key(language)?) else {
            return Ok(());
        };
        send_notification(
            &session.stdin,
            "textDocument/didSave",
            json!({
                "textDocument": { "uri": path_to_uri(Path::new(path)) },
                "text": text
            }),
        )
    }

    pub fn close(&self, path: &str, language: &str) -> Result<(), String> {
        let Some(session) = self.sessions.get(server_key(language)?) else {
            return Ok(());
        };
        if let Ok(mut versions) = self.versions.lock() {
            versions.remove(path);
        }
        send_notification(
            &session.stdin,
            "textDocument/didClose",
            json!({ "textDocument": { "uri": path_to_uri(Path::new(path)) } }),
        )
    }

    pub fn handle(&self, language: &str) -> Result<Option<LspHandle>, String> {
        let server = server_key(language)?;
        Ok(self.sessions.get(server).map(|session| LspHandle {
            stdin: session.stdin.clone(),
            pending: session.pending.clone(),
            next_id: session.next_id.clone(),
        }))
    }
}

impl LspHandle {
    pub fn request(&self, method: &str, params: Value) -> Result<Value, String> {
        if !allowed_method(method) {
            return Err(format!("language server method is not allowed: {method}"));
        }
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (sender, receiver) = mpsc::channel();
        self.pending
            .lock()
            .map_err(|err| err.to_string())?
            .insert(id, sender);
        if let Err(error) = send_message(
            &self.stdin,
            json!({
                "jsonrpc": "2.0",
                "id": id,
                "method": method,
                "params": params,
            }),
        ) {
            let _ = self.pending.lock().map(|mut pending| pending.remove(&id));
            return Err(error);
        }
        match receiver.recv_timeout(Duration::from_secs(3)) {
            Ok(message) => {
                if let Some(error) = message.get("error") {
                    return Err(error.to_string());
                }
                Ok(message.get("result").cloned().unwrap_or(Value::Null))
            }
            Err(_) => {
                let _ = self.pending.lock().map(|mut pending| pending.remove(&id));
                Err("language server timed out".to_string())
            }
        }
    }
}

impl Drop for LspManager {
    fn drop(&mut self) {
        self.shutdown();
    }
}

fn wait_ready(session: &LspSession) -> Result<(), String> {
    match session.ready.recv_timeout(Duration::from_secs(8)) {
        Ok(result) => result,
        Err(_) => Err("language server did not start".to_string()),
    }
}

fn spawn_session(
    app: &AppHandle,
    root: &Path,
    server: &str,
    program: &Path,
) -> Result<LspSession, String> {
    let mut command = server_command(program, server);
    command
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    let mut child = command.spawn().map_err(|err| err.to_string())?;
    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "language server stdin is missing".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "language server stdout is missing".to_string())?;
    let stdin = Arc::new(Mutex::new(stdin));
    let pending = Arc::new(Mutex::new(HashMap::new()));
    let next_id = Arc::new(AtomicI64::new(2));
    let (sender, receiver) = mpsc::channel();
    let app = app.clone();
    let writer = stdin.clone();
    let replies = pending.clone();
    std::thread::spawn(move || read_messages(stdout, writer, app, sender, replies));
    send_message(
        &stdin,
        json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "processId": std::process::id(),
                "rootUri": path_to_uri(root),
                "capabilities": {
                    "textDocument": {
                        "synchronization": { "didSave": true },
                        "publishDiagnostics": {},
                        "completion": { "completionItem": { "snippetSupport": true } },
                        "hover": { "contentFormat": ["plaintext", "markdown"] },
                        "definition": {},
                        "references": {},
                        "rename": { "prepareSupport": true },
                        "codeAction": {},
                        "documentSymbol": {},
                        "inlayHint": {},
                        "signatureHelp": { "signatureInformation": { "documentationFormat": ["plaintext", "markdown"] } }
                    },
                    "workspace": { "symbol": {} }
                },
                "workspaceFolders": [{ "uri": path_to_uri(root), "name": "workspace" }]
            }
        }),
    )?;
    Ok(LspSession {
        child,
        stdin,
        pending,
        next_id,
        ready: receiver,
    })
}

fn read_messages(
    stdout: impl Read + Send,
    stdin: Arc<Mutex<ChildStdin>>,
    app: AppHandle,
    ready: mpsc::Sender<Result<(), String>>,
    pending: Arc<Mutex<HashMap<i64, mpsc::Sender<Value>>>>,
) {
    let mut reader = BufReader::new(stdout);
    let mut announced = false;
    while let Some(body) = read_body(&mut reader) {
        let Ok(message) = serde_json::from_slice::<Value>(&body) else {
            continue;
        };
        if message.get("method").is_none() {
            if let Some(id) = message.get("id").and_then(Value::as_i64) {
                if id == 1 {
                    if !announced {
                        announced = true;
                        let outcome = initialize_outcome(&message);
                        if outcome.is_ok() {
                            let _ = send_notification(&stdin, "initialized", json!({}));
                        }
                        let _ = ready.send(outcome);
                    }
                } else if let Ok(mut waiting) = pending.lock() {
                    if let Some(sender) = waiting.remove(&id) {
                        let _ = sender.send(message);
                    }
                }
                continue;
            }
        } else if let Some(method) = message.get("method").and_then(Value::as_str) {
            if method == "textDocument/publishDiagnostics" {
                emit_diagnostics(&app, &message);
            } else if let Some(id) = message.get("id").cloned() {
                let result = if method == "workspace/configuration" {
                    let count = message
                        .pointer("/params/items")
                        .and_then(Value::as_array)
                        .map_or(0, Vec::len);
                    Value::Array(vec![Value::Null; count])
                } else {
                    Value::Null
                };
                let _ = send_message(
                    &stdin,
                    json!({ "jsonrpc": "2.0", "id": id, "result": result }),
                );
            }
        }
    }
}

fn initialize_outcome(message: &Value) -> Result<(), String> {
    let Some(error) = message.get("error") else {
        return Ok(());
    };
    Err(error
        .get("message")
        .and_then(Value::as_str)
        .unwrap_or("language server failed to start")
        .to_string())
}

fn emit_diagnostics(app: &AppHandle, message: &Value) {
    let Some(params) = message.get("params") else {
        return;
    };
    let Some(uri) = params.get("uri").and_then(Value::as_str) else {
        return;
    };
    let diagnostics = params
        .get("diagnostics")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| {
                    let message = item.get("message")?.as_str()?.to_string();
                    let range = item.get("range")?;
                    let start = range.get("start")?;
                    let end = range.get("end");
                    let line = start.get("line").and_then(Value::as_u64).unwrap_or(0) as u32 + 1;
                    let character = start.get("character").and_then(Value::as_u64).unwrap_or(0) as u32;
                    Some(LspDiagnostic {
                        line,
                        character,
                        end_line: end
                            .and_then(|value| value.get("line"))
                            .and_then(Value::as_u64)
                            .map(|value| value as u32 + 1)
                            .unwrap_or(line),
                        end_character: end
                            .and_then(|value| value.get("character"))
                            .and_then(Value::as_u64)
                            .map(|value| value as u32)
                            .unwrap_or(character),
                        message,
                        severity: item.get("severity").and_then(Value::as_u64).unwrap_or(1) as u32,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let _ = app.emit(
        DIAGNOSTICS_EVENT,
        DiagnosticsPayload {
            path: uri_to_path(uri),
            diagnostics,
        },
    );
}

fn read_body(reader: &mut BufReader<impl Read>) -> Option<Vec<u8>> {
    let mut length = None;
    loop {
        let mut line = String::new();
        let count = reader.read_line(&mut line).ok()?;
        if count == 0 {
            return None;
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        if let Some(value) = trimmed
            .strip_prefix("Content-Length:")
            .or_else(|| trimmed.strip_prefix("content-length:"))
        {
            length = value.trim().parse().ok();
        }
    }
    let length = length?;
    let mut body = vec![0; length];
    reader.read_exact(&mut body).ok()?;
    Some(body)
}

fn send_notification(stdin: &Arc<Mutex<ChildStdin>>, method: &str, params: Value) -> Result<(), String> {
    send_message(
        stdin,
        json!({ "jsonrpc": "2.0", "method": method, "params": params }),
    )
}

fn send_message(stdin: &Arc<Mutex<ChildStdin>>, message: Value) -> Result<(), String> {
    let body = serde_json::to_vec(&message).map_err(|err| err.to_string())?;
    let header = format!("Content-Length: {}\r\n\r\n", body.len());
    let mut writer = stdin.lock().map_err(|err| err.to_string())?;
    writer
        .write_all(header.as_bytes())
        .and_then(|_| writer.write_all(&body))
        .and_then(|_| writer.flush())
        .map_err(|err| err.to_string())
}

fn server_command(program: &Path, server: &str) -> Command {
    let script = program
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("cmd") || extension.eq_ignore_ascii_case("bat"));
    let mut command = if script {
        let mut command = Command::new("cmd.exe");
        command.arg("/D").arg("/C").arg(program);
        command
    } else {
        Command::new(program)
    };
    if uses_stdio_flag(server) {
        command.arg("--stdio");
    }
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    command
}

fn uses_stdio_flag(server: &str) -> bool {
    server == "typescript" || server == "python"
}

pub fn allowed_method(method: &str) -> bool {
    matches!(
        method,
        "textDocument/completion"
            | "textDocument/hover"
            | "textDocument/definition"
            | "textDocument/references"
            | "textDocument/rename"
            | "textDocument/prepareRename"
            | "textDocument/codeAction"
            | "textDocument/documentSymbol"
            | "textDocument/inlayHint"
            | "textDocument/signatureHelp"
            | "workspace/symbol"
    )
}

pub fn server_key(language: &str) -> Result<&'static str, String> {
    match language {
        "rust" => Ok("rust"),
        "javascript" | "javascriptreact" | "typescript" | "typescriptreact" => Ok("typescript"),
        "python" => Ok("python"),
        "go" => Ok("go"),
        "c" | "cpp" | "objectivec" | "objectivecpp" => Ok("clangd"),
        other => Err(format!("language server is not allowed: {other}")),
    }
}

pub fn resolve_server(server: &str) -> Result<PathBuf, String> {
    let names: &[&str] = match server {
        "rust" => {
            if cfg!(windows) {
                &["rust-analyzer.exe", "rust-analyzer"]
            } else {
                &["rust-analyzer"]
            }
        }
        "typescript" => {
            if cfg!(windows) {
                &["typescript-language-server.cmd", "typescript-language-server.exe", "typescript-language-server"]
            } else {
                &["typescript-language-server"]
            }
        }
        "python" => {
            if cfg!(windows) {
                &["pyright-langserver.cmd", "pyright-langserver.exe", "pyright-langserver"]
            } else {
                &["pyright-langserver"]
            }
        }
        "go" => {
            if cfg!(windows) {
                &["gopls.exe", "gopls"]
            } else {
                &["gopls"]
            }
        }
        "clangd" => {
            if cfg!(windows) {
                &["clangd.exe", "clangd"]
            } else {
                &["clangd"]
            }
        }
        other => return Err(format!("language server is not allowed: {other}")),
    };
    for name in names {
        if let Some(path) = search_path(name) {
            return Ok(path);
        }
    }
    if server == "rust" {
        if let Some(path) = cargo_bin(if cfg!(windows) { "rust-analyzer.exe" } else { "rust-analyzer" }) {
            return Ok(path);
        }
    }
    Err(format!("language server was not found: {server}"))
}

fn language_id(language: &str) -> &str {
    match language {
        "javascriptreact" => "javascript",
        "typescriptreact" => "typescript",
        "objectivec" => "objective-c",
        "objectivecpp" => "objective-cpp",
        other => other,
    }
}

fn path_to_uri(path: &Path) -> String {
    let text = encode_uri_path(&path.to_string_lossy().replace('\\', "/"));
    if let Some(rest) = text.strip_prefix("//") {
        format!("file://{rest}")
    } else if text.starts_with('/') {
        format!("file://{text}")
    } else {
        format!("file:///{text}")
    }
}

fn encode_uri_path(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~' | b'/' | b':') {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

fn uri_to_path(uri: &str) -> String {
    let decoded = percent_decode(uri.trim_start_matches("file://"));
    let rest = if decoded.len() > 2 && decoded.as_bytes()[0] == b'/' && decoded.as_bytes()[2] == b':' {
        &decoded[1..]
    } else {
        decoded.as_str()
    };
    rest.replace('/', std::path::MAIN_SEPARATOR_STR)
}

fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            let encoded = std::str::from_utf8(&bytes[index + 1..index + 3]).unwrap_or("");
            if let Ok(byte) = u8::from_str_radix(encoded, 16) {
                decoded.push(byte);
                index += 3;
                continue;
            }
        }
        decoded.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&decoded).into_owned()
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

fn cargo_bin(file_name: &str) -> Option<PathBuf> {
    let mut homes = Vec::new();
    if let Ok(cargo_home) = std::env::var("CARGO_HOME") {
        homes.push(PathBuf::from(cargo_home).join("bin"));
    }
    if let Ok(profile) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        homes.push(PathBuf::from(profile).join(".cargo").join("bin"));
    }
    homes
        .into_iter()
        .map(|dir| dir.join(file_name))
        .find(|path| path.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uris_are_encoded_and_round_trip() {
        let path = "/home/me/My Project/#1/100%.rs";
        let uri = path_to_uri(Path::new(path));
        assert_eq!(uri, "file:///home/me/My%20Project/%231/100%25.rs");
        assert_eq!(uri_to_path(&uri), path);
    }
}
