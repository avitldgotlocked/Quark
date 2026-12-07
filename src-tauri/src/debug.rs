use crate::workspace::resolve_in_workspace;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Shutdown, SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use tungstenite::stream::MaybeTlsStream;
use tungstenite::{Message, WebSocket};

const OUTPUT_EVENT: &str = "debug-output";
const STOPPED_EVENT: &str = "debug-stopped";
const TERMINATED_EVENT: &str = "debug-terminated";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DebugFrame {
    pub id: i64,
    pub name: String,
    pub path: String,
    pub line: u32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DebugVariable {
    pub name: String,
    pub value: String,
    pub type_name: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebugPoints {
    pub path: String,
    pub lines: Vec<u32>,
}

enum Kind {
    Python,
    Go,
    Node,
    Php,
}

enum Backend {
    Dap(DapLink),
    Node(NodeLink),
    Php(PhpLink),
}

struct DapLink {
    child: Child,
    stdin: Arc<Mutex<Box<dyn Write + Send>>>,
    pending: Arc<Mutex<HashMap<i64, Sender<Value>>>>,
    next_seq: Arc<AtomicI64>,
    thread_id: Arc<AtomicI64>,
    breakpoint_paths: Mutex<Vec<String>>,
}

struct NodeFrame {
    id: i64,
    name: String,
    path: String,
    line: u32,
    scopes: Vec<String>,
}

struct NodeLink {
    child: Child,
    outgoing: Sender<String>,
    pending: Arc<Mutex<HashMap<i64, Sender<Value>>>>,
    next_id: Arc<AtomicI64>,
    frames: Arc<Mutex<Vec<NodeFrame>>>,
    breakpoint_ids: Mutex<Vec<String>>,
    arm_entry: Arc<AtomicBool>,
}

struct Session {
    backend: Backend,
    ended: Arc<AtomicBool>,
}

pub struct DebugManager {
    session: Option<Session>,
}

impl DebugManager {
    pub fn new() -> Self {
        Self { session: None }
    }

    pub fn stop(&mut self) {
        if let Some(mut session) = self.session.take() {
            session.shutdown();
        }
    }

    pub fn start(
        &mut self,
        app: &AppHandle,
        root: &Path,
        path: &str,
        language: &str,
        breakpoints: &[DebugPoints],
    ) -> Result<(), String> {
        self.stop();
        let program = resolve_in_workspace(root, Path::new(path))?;
        let kind = kind_for(language)?;
        let points = confined_points(&root, breakpoints);
        let ended = Arc::new(AtomicBool::new(false));
        let backend = match kind {
            Kind::Python | Kind::Go => {
                Backend::Dap(start_dap(app, &root, &program, kind, &points, ended.clone())?)
            }
            Kind::Node => Backend::Node(start_node(app, &root, &program, &points, ended.clone())?),
            Kind::Php => Backend::Php(start_php(app, &root, &program, &points, ended.clone())?),
        };
        self.session = Some(Session { backend, ended });
        Ok(())
    }

    pub fn set_breakpoints(&mut self, root: &Path, breakpoints: &[DebugPoints]) -> Result<(), String> {
        let Some(session) = self.session.as_mut() else {
            return Ok(());
        };
        let points = confined_points(root, breakpoints);
        match &mut session.backend {
            Backend::Dap(link) => replace_dap_breakpoints(link, &points)?,
            Backend::Node(link) => set_node_breakpoints(link, &points)?,
            Backend::Php(link) => php_send(link, PhpCmd::Breakpoints(points))?,
        }
        Ok(())
    }

    pub fn resume(&mut self, command: &str) -> Result<(), String> {
        let session = self.session.as_mut().ok_or_else(|| "No debug session".to_string())?;
        match &mut session.backend {
            Backend::Dap(link) => {
                let thread_id = link.thread_id.load(Ordering::Relaxed).max(1);
                let _ = dap_request(
                    link,
                    command,
                    json!({ "threadId": thread_id }),
                )?;
                Ok(())
            }
            Backend::Node(link) => {
                let method = match command {
                    "continue" => "Debugger.resume",
                    "next" => "Debugger.stepOver",
                    "stepIn" => "Debugger.stepInto",
                    "stepOut" => "Debugger.stepOut",
                    "pause" => "Debugger.pause",
                    _ => return Err("step is not allowed".to_string()),
                };
                let _ = node_call(link, method, json!({}))?;
                Ok(())
            }
            Backend::Php(link) => php_resume(link, command),
        }
    }

    pub fn stack(&mut self) -> Result<Vec<DebugFrame>, String> {
        let Some(session) = self.session.as_mut() else {
            return Ok(Vec::new());
        };
        match &mut session.backend {
            Backend::Dap(link) => {
                let thread_id = link.thread_id.load(Ordering::Relaxed).max(1);
                let message = dap_request(link, "stackTrace", json!({ "threadId": thread_id, "startFrame": 0, "levels": 40 }))?;
                let frames = message
                    .pointer("/body/stackFrames")
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default();
                Ok(frames
                    .iter()
                    .filter_map(|frame| {
                        let id = frame.get("id").and_then(Value::as_i64)?;
                        let name = frame.get("name").and_then(Value::as_str).unwrap_or("frame").to_string();
                        let path = frame
                            .pointer("/source/path")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string();
                        let line = frame.get("line").and_then(Value::as_u64).unwrap_or(1) as u32;
                        Some(DebugFrame { id, name, path, line })
                    })
                    .collect())
            }
            Backend::Node(link) => {
                let frames = link.frames.lock().map_err(|err| err.to_string())?;
                Ok(frames
                    .iter()
                    .map(|frame| DebugFrame {
                        id: frame.id,
                        name: frame.name.clone(),
                        path: frame.path.clone(),
                        line: frame.line,
                    })
                    .collect())
            }
            Backend::Php(link) => php_stack(link),
        }
    }

    pub fn variables(&mut self, frame_id: i64) -> Result<Vec<DebugVariable>, String> {
        let Some(session) = self.session.as_mut() else {
            return Ok(Vec::new());
        };
        match &mut session.backend {
            Backend::Dap(link) => dap_variables(link, frame_id),
            Backend::Node(link) => node_variables(link, frame_id),
            Backend::Php(link) => php_variables(link, frame_id),
        }
    }
}

impl Session {
    fn shutdown(&mut self) {
        self.ended.store(true, Ordering::Relaxed);
        match &mut self.backend {
            Backend::Dap(link) => {
                let _ = link.child.kill();
                let _ = link.child.wait();
            }
            Backend::Node(link) => {
                let _ = link.child.kill();
                let _ = link.child.wait();
            }
            Backend::Php(link) => {
                let _ = link.interrupt.lock().map(|stream| stream.shutdown(Shutdown::Both));
                let _ = link.child.kill();
                let _ = link.child.wait();
            }
        }
    }
}

impl Drop for DebugManager {
    fn drop(&mut self) {
        self.stop();
    }
}

fn kind_for(language: &str) -> Result<Kind, String> {
    match language {
        "python" => Ok(Kind::Python),
        "go" => Ok(Kind::Go),
        "javascript" | "javascriptreact" | "typescript" | "typescriptreact" => Ok(Kind::Node),
        "php" => Ok(Kind::Php),
        _ => Err("This file cannot be debugged.".to_string()),
    }
}

fn confined_points(root: &Path, breakpoints: &[DebugPoints]) -> Vec<DebugPoints> {
    let mut points = Vec::new();
    for point in breakpoints {
        let Ok(path) = resolve_in_workspace(root, Path::new(&point.path)) else {
            continue;
        };
        let mut lines: Vec<u32> = point.lines.iter().copied().filter(|line| *line > 0).collect();
        lines.sort_unstable();
        lines.dedup();
        if lines.is_empty() {
            continue;
        }
        points.push(DebugPoints {
            path: path.to_string_lossy().into_owned(),
            lines,
        });
    }
    points
}

fn start_dap(
    app: &AppHandle,
    root: &Path,
    program: &Path,
    kind: Kind,
    breakpoints: &[DebugPoints],
    ended: Arc<AtomicBool>,
) -> Result<DapLink, String> {
    let (child, dap_read, dap_write, missing, notes) = match kind {
        Kind::Python => launch_debugpy(app, root)?,
        Kind::Go => launch_delve(app, program)?,
        Kind::Node => return Err("node was not found".to_string()),
        Kind::Php => return Err("php was not found".to_string()),
    };
    let stdin = Arc::new(Mutex::new(dap_write));
    let pending = Arc::new(Mutex::new(HashMap::new()));
    let thread_id = Arc::new(AtomicI64::new(1));
    let next_seq = Arc::new(AtomicI64::new(1));
    let stop_seq = Arc::new(AtomicI64::new(0));
    let stop_reason = Arc::new(Mutex::new(String::from("paused")));
    let (ready_tx, ready_rx) = mpsc::sync_channel(1);
    let app_reader = app.clone();
    let pending_reader = pending.clone();
    let stdin_reader = stdin.clone();
    let thread_reader = thread_id.clone();
    let seq_reader = next_seq.clone();
    let stop_reader = stop_seq.clone();
    let reason_reader = stop_reason.clone();
    let ended_reader = ended.clone();
    thread::spawn(move || {
        read_dap(
            dap_read,
            app_reader,
            pending_reader,
            stdin_reader,
            thread_reader,
            seq_reader,
            stop_reader,
            reason_reader,
            ready_tx,
            ended_reader,
        );
    });
    let mut link = DapLink {
        child,
        stdin,
        pending,
        next_seq,
        thread_id,
        breakpoint_paths: Mutex::new(Vec::new()),
    };
    let initialized = dap_request(
        &link,
        "initialize",
        json!({
            "clientID": "quark",
            "clientName": "Quark",
            "adapterID": "quark",
            "pathFormat": "path",
            "linesStartAt1": true,
            "columnsStartAt1": true,
            "supportsVariableType": true
        }),
    );
    if let Err(err) = initialized {
        let _ = link.child.kill();
        return Err(adapter_error(missing, &notes, &err));
    }
    let launch = match kind {
        Kind::Python => json!({
            "request": "launch",
            "program": program,
            "cwd": root,
            "console": "internalConsole",
            "stopOnEntry": false,
            "justMyCode": true
        }),
        Kind::Go => {
            let work = program.parent().unwrap_or(root);
            json!({
                "request": "launch",
                "mode": "debug",
                "program": program,
                "cwd": work,
                "dlvCwd": work,
                "outputMode": "remote",
                "args": [],
                "stopOnEntry": false
            })
        }
        Kind::Node | Kind::Php => json!({}),
    };
    let (launch_tx, launch_rx) = mpsc::channel();
    let launch_seq = link.next_seq.fetch_add(1, Ordering::Relaxed);
    link.pending.lock().map_err(|err| err.to_string())?.insert(launch_seq, launch_tx);
    write_dap(&link, launch_seq, "launch", launch)?;
    let ready_for = if matches!(kind, Kind::Go) { 90 } else { 20 };
    let ready_deadline = Instant::now() + Duration::from_secs(ready_for);
    let mut early_launch = None;
    loop {
        let remaining = ready_deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            let _ = link.child.kill();
            return Err(adapter_error(missing, &notes, "the debugger did not start"));
        }
        match ready_rx.recv_timeout(remaining.min(Duration::from_millis(200))) {
            Ok(()) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if let Ok(message) = launch_rx.try_recv() {
                    if message.get("success").and_then(Value::as_bool) == Some(false) {
                        let _ = link.child.kill();
                        return Err(adapter_error(missing, &notes, &response_error(&message)));
                    }
                    early_launch = Some(message);
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                let _ = link.child.kill();
                return Err(adapter_error(missing, &notes, "the debugger did not start"));
            }
        }
    }
    if let Err(err) = replace_dap_breakpoints(&link, breakpoints) {
        let _ = link.child.kill();
        return Err(err);
    }
    if let Err(err) = dap_request(&link, "configurationDone", json!({})) {
        let _ = link.child.kill();
        return Err(err);
    }
    let launch_message = if let Some(message) = early_launch {
        message
    } else {
        launch_rx.recv_timeout(Duration::from_secs(30)).map_err(|_| {
            let _ = link.child.kill();
            adapter_error(missing, &notes, "the program did not start")
        })?
    };
    if launch_message.get("success").and_then(Value::as_bool) == Some(false) {
        let _ = link.child.kill();
        return Err(adapter_error(missing, &notes, &response_error(&launch_message)));
    }
    Ok(link)
}

fn launch_debugpy(
    app: &AppHandle,
    root: &Path,
) -> Result<(Child, Box<dyn Read + Send>, Box<dyn Write + Send>, &'static str, Arc<Mutex<String>>), String> {
    let program_name = find_tool(&["python.exe", "python3.exe", "py.exe", "python3", "python", "py"])
        .ok_or_else(|| "debugpy was not found".to_string())?;
    let mut command = hidden_command(&program_name);
    command
        .args(["-m", "debugpy.adapter"])
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = command.spawn().map_err(|_| "debugpy was not found".to_string())?;
    let stdin = child.stdin.take().ok_or_else(|| "debugpy was not found".to_string())?;
    let stdout = child.stdout.take().ok_or_else(|| "debugpy was not found".to_string())?;
    let stderr = child.stderr.take().ok_or_else(|| "debugpy was not found".to_string())?;
    let notes = Arc::new(Mutex::new(String::new()));
    pump_text(app.clone(), stderr, "stderr", notes.clone());
    Ok((child, Box::new(stdout), Box::new(stdin), "debugpy was not found", notes))
}

fn launch_delve(
    app: &AppHandle,
    program: &Path,
) -> Result<(Child, Box<dyn Read + Send>, Box<dyn Write + Send>, &'static str, Arc<Mutex<String>>), String> {
    let program_name = find_tool(&["dlv.exe", "dlv"])
        .or_else(|| go_bin(if cfg!(windows) { "dlv.exe" } else { "dlv" }))
        .ok_or_else(|| "dlv was not found".to_string())?;
    let work = program.parent().unwrap_or(program);
    let mut command = hidden_command(&program_name);
    command
        .args(["dap", "-l", "127.0.0.1:0"])
        .current_dir(work)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = command.spawn().map_err(|_| "dlv was not found".to_string())?;
    let stdout = child.stdout.take().ok_or_else(|| "dlv was not found".to_string())?;
    let stderr = child.stderr.take().ok_or_else(|| "dlv was not found".to_string())?;
    let notes = Arc::new(Mutex::new(String::new()));
    pump_text(app.clone(), stderr, "stderr", notes.clone());
    let (addr_tx, addr_rx) = mpsc::channel();
    let app_out = app.clone();
    thread::spawn(move || read_delve_stdout(stdout, app_out, addr_tx));
    let addr = match addr_rx.recv_timeout(Duration::from_secs(8)) {
        Ok(Ok(addr)) => addr,
        Ok(Err(err)) => {
            let _ = child.kill();
            return Err(err);
        }
        Err(_) => {
            let _ = child.kill();
            return Err("dlv did not start".to_string());
        }
    };
    let stream = connect_local(&addr).map_err(|err| {
        let _ = child.kill();
        err
    })?;
    let _ = stream.set_nodelay(true);
    let reader = stream.try_clone().map_err(|err| {
        let _ = child.kill();
        err.to_string()
    })?;
    Ok((child, Box::new(reader), Box::new(stream), "dlv was not found", notes))
}

fn read_delve_stdout(stdout: impl Read, app: AppHandle, addr_tx: Sender<Result<String, String>>) {
    let mut reader = BufReader::new(stdout);
    let mut seen = String::new();
    let mut sent = false;
    let mut buffer = [0; 4096];
    loop {
        match reader.read(&mut buffer) {
            Ok(0) | Err(_) => break,
            Ok(count) => {
                let text = String::from_utf8_lossy(&buffer[..count]).into_owned();
                emit_output(&app, "console", &text);
                seen.push_str(&text);
                if !sent {
                    if let Some(addr) = delve_addr(&seen) {
                        sent = true;
                        let _ = addr_tx.send(Ok(addr));
                    }
                }
            }
        }
    }
    if !sent {
        let _ = addr_tx.send(Err("dlv did not start".to_string()));
    }
}

fn delve_addr(text: &str) -> Option<String> {
    let marker = "DAP server listening at:";
    let start = text.find(marker)? + marker.len();
    let rest = text[start..].trim_start();
    let end = rest.find(char::is_whitespace)?;
    let addr = &rest[..end];
    if delve_addr_allowed(addr) { Some(addr.to_string()) } else { None }
}

fn delve_addr_allowed(addr: &str) -> bool {
    let Some(port) = addr.strip_prefix("127.0.0.1:") else {
        return false;
    };
    let Ok(port) = port.parse::<u16>() else {
        return false;
    };
    port != 0
}

fn connect_local(addr: &str) -> Result<TcpStream, String> {
    let port = addr
        .strip_prefix("127.0.0.1:")
        .and_then(|port| port.parse::<u16>().ok())
        .filter(|port| *port != 0)
        .ok_or_else(|| "dlv did not start".to_string())?;
    TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), Duration::from_secs(5))
        .map_err(|_| "dlv did not start".to_string())
}

fn response_error(message: &Value) -> String {
    message
        .pointer("/body/error/message")
        .or_else(|| message.pointer("/message"))
        .and_then(Value::as_str)
        .unwrap_or("the program did not start")
        .to_string()
}

fn replace_dap_breakpoints(link: &DapLink, points: &[DebugPoints]) -> Result<(), String> {
    let mut known = link.breakpoint_paths.lock().map_err(|err| err.to_string())?;
    let mut paths = known.clone();
    for point in points {
        if !paths.iter().any(|item| item == &point.path) {
            paths.push(point.path.clone());
        }
    }
    for path in &paths {
        let lines = points
            .iter()
            .find(|point| &point.path == path)
            .map(|point| point.lines.clone())
            .unwrap_or_default();
        set_dap_breakpoints(
            link,
            &DebugPoints {
                path: path.clone(),
                lines,
            },
        )?;
    }
    *known = points.iter().map(|point| point.path.clone()).collect();
    Ok(())
}

fn set_dap_breakpoints(link: &DapLink, point: &DebugPoints) -> Result<(), String> {
    let breakpoints: Vec<Value> = point.lines.iter().map(|line| json!({ "line": line })).collect();
    let _ = dap_request(
        link,
        "setBreakpoints",
        json!({
            "source": { "path": point.path },
            "breakpoints": breakpoints
        }),
    )?;
    Ok(())
}

fn dap_variables(link: &DapLink, frame_id: i64) -> Result<Vec<DebugVariable>, String> {
    let scopes = dap_request(link, "scopes", json!({ "frameId": frame_id }))?;
    let mut variables = Vec::new();
    let scope_list = scopes
        .pointer("/body/scopes")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for scope in scope_list {
        let name = scope.get("name").and_then(Value::as_str).unwrap_or("");
        if name.eq_ignore_ascii_case("global") || scope.get("expensive").and_then(Value::as_bool) == Some(true) {
            continue;
        }
        let Some(reference) = scope.get("variablesReference").and_then(Value::as_i64) else {
            continue;
        };
        if reference == 0 {
            continue;
        }
        let listed = dap_request(link, "variables", json!({ "variablesReference": reference }))?;
        push_dap_variables(&mut variables, &listed);
        if variables.len() >= 200 {
            break;
        }
    }
    variables.truncate(200);
    Ok(variables)
}

fn push_dap_variables(variables: &mut Vec<DebugVariable>, message: &Value) {
    let Some(items) = message.pointer("/body/variables").and_then(Value::as_array) else {
        return;
    };
    for item in items {
        let name = item.get("name").and_then(Value::as_str).unwrap_or("").to_string();
        if name.is_empty() || grouped_variable(&name) {
            continue;
        }
        variables.push(DebugVariable {
            name,
            value: item.get("value").and_then(Value::as_str).unwrap_or("").to_string(),
            type_name: item.get("type").and_then(Value::as_str).unwrap_or("").to_string(),
        });
    }
}

fn start_node(
    app: &AppHandle,
    root: &Path,
    program: &Path,
    breakpoints: &[DebugPoints],
    ended: Arc<AtomicBool>,
) -> Result<NodeLink, String> {
    let node = find_tool(&["node.exe", "node"]).ok_or_else(|| "node was not found".to_string())?;
    let mut command = hidden_command(&node);
    command
        .arg("--inspect-brk=127.0.0.1:0")
        .arg(program)
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = command.spawn().map_err(|_| "node was not found".to_string())?;
    let stdout = child.stdout.take().ok_or_else(|| "node was not found".to_string())?;
    let stderr = child.stderr.take().ok_or_else(|| "node was not found".to_string())?;
    let (url_tx, url_rx) = mpsc::channel();
    let app_err = app.clone();
    let ended_err = ended.clone();
    thread::spawn(move || read_node_stderr(stderr, app_err, url_tx, ended_err));
    let app_out = app.clone();
    let ended_out = ended.clone();
    thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        let mut buffer = [0; 4096];
        loop {
            if ended_out.load(Ordering::Relaxed) {
                break;
            }
            match reader.read(&mut buffer) {
                Ok(0) | Err(_) => break,
                Ok(count) => emit_output(&app_out, "stdout", &String::from_utf8_lossy(&buffer[..count])),
            }
        }
    });
    let url = url_rx.recv_timeout(Duration::from_secs(8)).map_err(|_| {
        let _ = child.kill();
        "node did not start the inspector".to_string()
    })??;
    if !inspector_url_allowed(&url) {
        let _ = child.kill();
        return Err("node did not start the inspector".to_string());
    }
    let (socket, _) = tungstenite::connect(&url).map_err(|err| err.to_string())?;
    if let MaybeTlsStream::Plain(tcp) = socket.get_ref() {
        let _ = tcp.set_read_timeout(Some(Duration::from_millis(80)));
    }
    let (outgoing_tx, outgoing_rx) = mpsc::channel();
    let pending = Arc::new(Mutex::new(HashMap::new()));
    let frames = Arc::new(Mutex::new(Vec::new()));
    let next_id = Arc::new(AtomicI64::new(1));
    let arm_entry = Arc::new(AtomicBool::new(false));
    let pending_io = pending.clone();
    let frames_io = frames.clone();
    let next_io = next_id.clone();
    let arm_io = arm_entry.clone();
    let app_io = app.clone();
    let ended_io = ended.clone();
    thread::spawn(move || node_io(socket, outgoing_rx, pending_io, frames_io, next_io, arm_io, app_io, ended_io));
    let mut link = NodeLink {
        child,
        outgoing: outgoing_tx,
        pending,
        next_id,
        frames,
        breakpoint_ids: Mutex::new(Vec::new()),
        arm_entry,
    };
    if let Err(err) = (|| {
        let _ = node_call(&link, "Debugger.enable", json!({}))?;
        let _ = node_call(&link, "Runtime.enable", json!({}))?;
        set_node_breakpoints(&link, breakpoints)?;
        link.arm_entry.store(true, Ordering::Relaxed);
        if let Err(err) = node_call(&link, "Runtime.runIfWaitingForDebugger", json!({})) {
            if !err.contains("not found") && !err.contains("wasn't found") {
                return Err(err);
            }
        }
        Ok(())
    })() {
        let _ = link.child.kill();
        let _ = link.child.wait();
        return Err(err);
    }
    Ok(link)
}

fn set_node_breakpoints(link: &NodeLink, breakpoints: &[DebugPoints]) -> Result<(), String> {
    let previous = link
        .breakpoint_ids
        .lock()
        .map_err(|err| err.to_string())?
        .drain(..)
        .collect::<Vec<_>>();
    for id in previous {
        let _ = node_call(link, "Debugger.removeBreakpoint", json!({ "breakpointId": id }));
    }
    for point in breakpoints {
        let url = path_to_uri(Path::new(&point.path));
        for line in &point.lines {
            let result = node_call(
                link,
                "Debugger.setBreakpointByUrl",
                json!({
                    "lineNumber": line.saturating_sub(1),
                    "url": url
                }),
            )?;
            if let Some(id) = result.get("breakpointId").and_then(Value::as_str) {
                link.breakpoint_ids.lock().map_err(|err| err.to_string())?.push(id.to_string());
            }
        }
    }
    Ok(())
}

fn node_variables(link: &NodeLink, frame_id: i64) -> Result<Vec<DebugVariable>, String> {
    let frames = link.frames.lock().map_err(|err| err.to_string())?;
    let Some(frame) = frames.iter().find(|frame| frame.id == frame_id) else {
        return Ok(Vec::new());
    };
    let scopes = frame.scopes.clone();
    drop(frames);
    let mut variables = Vec::new();
    for object_id in scopes {
        let result = node_call(
            link,
            "Runtime.getProperties",
            json!({ "objectId": object_id, "ownProperties": true }),
        )?;
        let Some(items) = result.get("result").and_then(Value::as_array) else {
            continue;
        };
        for item in items {
            let name = item.get("name").and_then(Value::as_str).unwrap_or("").to_string();
            if name.is_empty() {
                continue;
            }
            let value = item.get("value").cloned().unwrap_or(Value::Null);
            variables.push(DebugVariable {
                name,
                value: cdp_value(&value),
                type_name: value.get("type").and_then(Value::as_str).unwrap_or("").to_string(),
            });
            if variables.len() >= 200 {
                return Ok(variables);
            }
        }
    }
    Ok(variables)
}

fn cdp_value(value: &Value) -> String {
    if let Some(text) = value.get("description").and_then(Value::as_str) {
        return text.to_string();
    }
    if let Some(text) = value.get("value").and_then(Value::as_str) {
        return text.to_string();
    }
    if let Some(number) = value.get("value").and_then(Value::as_f64) {
        return number.to_string();
    }
    if let Some(flag) = value.get("value").and_then(Value::as_bool) {
        return flag.to_string();
    }
    value.get("type").and_then(Value::as_str).unwrap_or("").to_string()
}

fn node_io(
    mut socket: WebSocket<MaybeTlsStream<TcpStream>>,
    outgoing: Receiver<String>,
    pending: Arc<Mutex<HashMap<i64, Sender<Value>>>>,
    frames: Arc<Mutex<Vec<NodeFrame>>>,
    next_id: Arc<AtomicI64>,
    arm_entry: Arc<AtomicBool>,
    app: AppHandle,
    ended: Arc<AtomicBool>,
) {
    let mut skipped_entry = false;
    let mut held_entry = false;
    loop {
        if ended.load(Ordering::Relaxed) {
            break;
        }
        if held_entry && arm_entry.load(Ordering::Relaxed) {
            held_entry = false;
            if send_node_resume(&mut socket, &next_id).is_err() {
                ended.store(true, Ordering::Relaxed);
                let _ = app.emit(TERMINATED_EVENT, json!({ "code": null }));
                return;
            }
        }
        while let Ok(text) = outgoing.try_recv() {
            if socket.send(Message::Text(text.into())).is_err() {
                ended.store(true, Ordering::Relaxed);
                let _ = app.emit(TERMINATED_EVENT, json!({ "code": null }));
                return;
            }
        }
        match socket.read() {
            Ok(Message::Text(text)) => {
                let Ok(message) = serde_json::from_str::<Value>(&text) else {
                    continue;
                };
                if let Some(id) = message.get("id").and_then(Value::as_i64) {
                    if let Ok(mut waiting) = pending.lock() {
                        if let Some(sender) = waiting.remove(&id) {
                            let _ = sender.send(message);
                        }
                    }
                    continue;
                }
                let Some(method) = message.get("method").and_then(Value::as_str) else {
                    continue;
                };
                if method == "Debugger.paused" {
                    remember_node_frames(&frames, &message);
                    let hits = message
                        .pointer("/params/hitBreakpoints")
                        .and_then(Value::as_array)
                        .is_some_and(|items| !items.is_empty());
                    if !skipped_entry && !hits {
                        skipped_entry = true;
                        held_entry = true;
                        continue;
                    }
                    skipped_entry = true;
                    emit_node_stop(&app, &message);
                } else if method == "Runtime.consoleAPICalled" {
                    if let Some(text) = console_text(&message) {
                        emit_output(&app, "console", &text);
                    }
                }
            }
            Ok(_) => {}
            Err(tungstenite::Error::Io(err))
                if err.kind() == std::io::ErrorKind::TimedOut || err.kind() == std::io::ErrorKind::WouldBlock => {}
            Err(_) => {
                if !ended.swap(true, Ordering::Relaxed) {
                    let _ = app.emit(TERMINATED_EVENT, json!({ "code": null }));
                }
                break;
            }
        }
    }
}

fn remember_node_frames(frames: &Arc<Mutex<Vec<NodeFrame>>>, message: &Value) {
    let Some(call_frames) = message.pointer("/params/callFrames").and_then(Value::as_array) else {
        return;
    };
    let mut stored = Vec::new();
    for (index, frame) in call_frames.iter().enumerate() {
        let url = frame.pointer("/url").and_then(Value::as_str).unwrap_or("");
        if url.starts_with("node:") {
            continue;
        }
        let scopes = frame
            .get("scopeChain")
            .and_then(Value::as_array)
            .map(|items| {
                items
                    .iter()
                    .filter(|scope| scope.get("type").and_then(Value::as_str) != Some("global"))
                    .filter_map(|scope| scope.pointer("/object/objectId").and_then(Value::as_str).map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        stored.push(NodeFrame {
            id: index as i64,
            name: frame
                .get("functionName")
                .and_then(Value::as_str)
                .filter(|name| !name.is_empty())
                .unwrap_or("anonymous")
                .to_string(),
            path: uri_to_path(url),
            line: frame
                .pointer("/location/lineNumber")
                .and_then(Value::as_u64)
                .map(|line| line as u32 + 1)
                .unwrap_or(1),
            scopes,
        });
    }
    if let Ok(mut slot) = frames.lock() {
        *slot = stored;
    }
}

fn send_node_resume(socket: &mut WebSocket<MaybeTlsStream<TcpStream>>, next_id: &AtomicI64) -> Result<(), ()> {
    let id = next_id.fetch_add(1, Ordering::Relaxed);
    let text = serde_json::to_string(&json!({ "id": id, "method": "Debugger.resume", "params": {} })).map_err(|_| ())?;
    socket.send(Message::Text(text.into())).map_err(|_| ())
}

fn emit_node_stop(app: &AppHandle, message: &Value) {
    let frame = message.pointer("/params/callFrames/0");
    let url = frame.and_then(|item| item.get("url")).and_then(Value::as_str).unwrap_or("");
    let line = frame
        .and_then(|item| item.pointer("/location/lineNumber"))
        .and_then(Value::as_u64)
        .map(|line| line as u32 + 1)
        .unwrap_or(1);
    let reason = message
        .pointer("/params/reason")
        .and_then(Value::as_str)
        .unwrap_or("paused");
    let _ = app.emit(
        STOPPED_EVENT,
        json!({ "path": uri_to_path(url), "line": line, "reason": reason }),
    );
}

fn console_text(message: &Value) -> Option<String> {
    let args = message.pointer("/params/args")?.as_array()?;
    let text = args
        .iter()
        .filter_map(|arg| {
            arg.get("value")
                .map(|value| value.to_string())
                .or_else(|| arg.get("description").and_then(Value::as_str).map(str::to_string))
        })
        .collect::<Vec<_>>()
        .join(" ");
    if text.is_empty() { None } else { Some(format!("{text}\n")) }
}

fn node_call(link: &NodeLink, method: &str, params: Value) -> Result<Value, String> {
    let id = link.next_id.fetch_add(1, Ordering::Relaxed);
    let (sender, receiver) = mpsc::channel();
    link.pending.lock().map_err(|err| err.to_string())?.insert(id, sender);
    let text = serde_json::to_string(&json!({ "id": id, "method": method, "params": params })).map_err(|err| err.to_string())?;
    link.outgoing.send(text).map_err(|_| "The debug session ended".to_string())?;
    let message = receiver
        .recv_timeout(Duration::from_secs(20))
        .map_err(|_| "The debugger timed out".to_string())?;
    if let Some(error) = message.get("error") {
        let text = error.get("message").and_then(Value::as_str).unwrap_or("The debugger failed");
        return Err(text.to_string());
    }
    Ok(message.get("result").cloned().unwrap_or(Value::Null))
}

fn read_node_stderr(stderr: impl Read, app: AppHandle, url_tx: Sender<Result<String, String>>, ended: Arc<AtomicBool>) {
    let mut reader = BufReader::new(stderr);
    let mut buffer = [0; 4096];
    let mut seen = String::new();
    let mut sent = false;
    loop {
        if ended.load(Ordering::Relaxed) {
            break;
        }
        match reader.read(&mut buffer) {
            Ok(0) | Err(_) => break,
            Ok(count) => {
                let text = String::from_utf8_lossy(&buffer[..count]).into_owned();
                let visible = visible_inspector_text(&text);
                if !visible.is_empty() {
                    emit_output(&app, "stderr", &visible);
                }
                seen.push_str(&text);
                if !sent {
                    if let Some(url) = inspector_url(&seen) {
                        sent = true;
                        let _ = url_tx.send(Ok(url.to_string()));
                    }
                }
            }
        }
    }
    if !sent {
        let _ = url_tx.send(Err("node did not start the inspector".to_string()));
    }
}

fn inspector_url(text: &str) -> Option<&str> {
    let marker = "ws://127.0.0.1:";
    let start = text.find(marker)?;
    let rest = &text[start..];
    let end = rest.find(char::is_whitespace)?;
    let url = &rest[..end];
    if inspector_url_allowed(url) { Some(url) } else { None }
}

fn inspector_url_allowed(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("ws://127.0.0.1:") else {
        return false;
    };
    let port = rest.split('/').next().unwrap_or("");
    !port.is_empty() && port.chars().all(|char| char.is_ascii_digit()) && rest.contains('/')
}

fn read_dap(
    stdout: impl Read,
    app: AppHandle,
    pending: Arc<Mutex<HashMap<i64, Sender<Value>>>>,
    stdin: Arc<Mutex<Box<dyn Write + Send>>>,
    thread_id: Arc<AtomicI64>,
    next_seq: Arc<AtomicI64>,
    stop_seq: Arc<AtomicI64>,
    stop_reason: Arc<Mutex<String>>,
    ready: mpsc::SyncSender<()>,
    ended: Arc<AtomicBool>,
) {
    let mut reader = BufReader::new(stdout);
    let mut announced = false;
    while let Some(body) = read_body(&mut reader) {
        let Ok(message) = serde_json::from_slice::<Value>(&body) else {
            continue;
        };
        let kind = message.get("type").and_then(Value::as_str).unwrap_or("");
        if kind == "response" {
            if let Some(seq) = message.get("request_seq").and_then(Value::as_i64) {
                if seq == stop_seq.load(Ordering::Relaxed) && seq != 0 {
                    let reason = stop_reason
                        .lock()
                        .map(|slot| slot.clone())
                        .unwrap_or_else(|_| "paused".to_string());
                    emit_stopped_frame(&app, &message, reason);
                    continue;
                }
                if let Ok(mut waiting) = pending.lock() {
                    if let Some(sender) = waiting.remove(&seq) {
                        let _ = sender.send(message);
                    }
                }
            }
            continue;
        }
        if kind != "event" {
            continue;
        }
        match message.get("event").and_then(Value::as_str).unwrap_or("") {
            "initialized" => {
                if !announced {
                    announced = true;
                    let _ = ready.send(());
                }
            }
            "output" => {
                let text = message.pointer("/body/output").and_then(Value::as_str).unwrap_or("");
                let stream = message.pointer("/body/category").and_then(Value::as_str).unwrap_or("console");
                if !text.is_empty() && !adapter_noise(text) {
                    emit_output(&app, stream, text);
                }
            }
            "stopped" => {
                if let Some(id) = message.pointer("/body/threadId").and_then(Value::as_i64) {
                    thread_id.store(id.max(1), Ordering::Relaxed);
                }
                let reason = message.pointer("/body/reason").and_then(Value::as_str).unwrap_or("paused").to_string();
                if let Ok(mut slot) = stop_reason.lock() {
                    *slot = reason.clone();
                }
                let seq = next_seq.fetch_add(1, Ordering::Relaxed);
                stop_seq.store(seq, Ordering::Relaxed);
                let thread = thread_id.load(Ordering::Relaxed).max(1);
                if write_bytes(
                    &stdin,
                    seq,
                    "stackTrace",
                    json!({ "threadId": thread, "startFrame": 0, "levels": 1 }),
                )
                .is_err()
                {
                    let _ = app.emit(STOPPED_EVENT, json!({ "path": "", "line": 1, "reason": reason }));
                }
            }
            "terminated" | "exited" => {
                if !ended.swap(true, Ordering::Relaxed) {
                    let code = message.pointer("/body/exitCode").and_then(Value::as_i64);
                    let _ = app.emit(TERMINATED_EVENT, json!({ "code": code }));
                }
            }
            _ => {}
        }
    }
    if !ended.swap(true, Ordering::Relaxed) {
        let _ = app.emit(TERMINATED_EVENT, json!({ "code": null }));
    }
}

fn emit_stopped_frame(app: &AppHandle, message: &Value, reason: String) {
    let frame = message.pointer("/body/stackFrames/0");
    let path = frame
        .and_then(|item| item.pointer("/source/path"))
        .and_then(Value::as_str)
        .unwrap_or("");
    let line = frame.and_then(|item| item.get("line")).and_then(Value::as_u64).unwrap_or(1) as u32;
    let _ = app.emit(STOPPED_EVENT, json!({ "path": path, "line": line, "reason": reason }));
}

fn write_dap(link: &DapLink, seq: i64, command: &str, arguments: Value) -> Result<(), String> {
    write_bytes(&link.stdin, seq, command, arguments)
}

fn write_bytes(stdin: &Arc<Mutex<Box<dyn Write + Send>>>, seq: i64, command: &str, arguments: Value) -> Result<(), String> {
    let message = json!({
        "seq": seq,
        "type": "request",
        "command": command,
        "arguments": arguments
    });
    let body = serde_json::to_vec(&message).map_err(|err| err.to_string())?;
    let header = format!("Content-Length: {}\r\n\r\n", body.len());
    let mut writer = stdin.lock().map_err(|err| err.to_string())?;
    writer
        .write_all(header.as_bytes())
        .and_then(|_| writer.write_all(&body))
        .and_then(|_| writer.flush())
        .map_err(|_| "The debug session ended".to_string())
}

fn dap_request(link: &DapLink, command: &str, arguments: Value) -> Result<Value, String> {
    let seq = link.next_seq.fetch_add(1, Ordering::Relaxed);
    let (sender, receiver) = mpsc::channel();
    link.pending.lock().map_err(|err| err.to_string())?.insert(seq, sender);
    write_dap(link, seq, command, arguments)?;
    let message = receiver
        .recv_timeout(Duration::from_secs(20))
        .map_err(|_| "The debugger timed out".to_string())?;
    if message.get("success").and_then(Value::as_bool) == Some(false) {
        let text = message
            .pointer("/body/error/message")
            .or_else(|| message.pointer("/message"))
            .and_then(Value::as_str)
            .unwrap_or("The debugger failed");
        return Err(text.to_string());
    }
    Ok(message)
}

fn grouped_variable(name: &str) -> bool {
    matches!(
        name,
        "special variables" | "function variables" | "class variables" | "protected variables"
    )
}

fn adapter_noise(text: &str) -> bool {
    matches!(text.trim(), "ptvsd" | "debugpy" | "pydevd")
}

fn visible_inspector_text(text: &str) -> String {
    let mut kept = String::new();
    for line in text.split_inclusive('\n') {
        let trimmed = line.trim();
        if trimmed.is_empty()
            || trimmed.starts_with("Debugger listening on")
            || trimmed.starts_with("Debugger attached")
            || trimmed.starts_with("For help, see:")
            || trimmed.starts_with("Waiting for the debugger")
        {
            continue;
        }
        kept.push_str(line);
    }
    kept
}

fn emit_output(app: &AppHandle, stream: &str, text: &str) {
    if text.is_empty() {
        return;
    }
    let _ = app.emit(OUTPUT_EVENT, json!({ "stream": stream, "text": text }));
}

fn pump_text(app: AppHandle, reader: impl Read + Send + 'static, stream: &'static str, notes: Arc<Mutex<String>>) {
    thread::spawn(move || {
        let mut reader = BufReader::new(reader);
        let mut buffer = [0; 4096];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) | Err(_) => break,
                Ok(count) => {
                    let text = String::from_utf8_lossy(&buffer[..count]).into_owned();
                    if let Ok(mut note) = notes.lock() {
                        if note.len() < 4000 {
                            note.push_str(&text);
                        }
                    }
                    emit_output(&app, stream, &text);
                }
            }
        }
    });
}

fn adapter_error(missing: &str, notes: &Arc<Mutex<String>>, fallback: &str) -> String {
    let note = notes.lock().map(|text| text.clone()).unwrap_or_default();
    if note.contains("No module named debugpy")
        || note.contains("debugpy was not found")
        || note.contains("Python was not found")
    {
        return missing.to_string();
    }
    if fallback == missing {
        return missing.to_string();
    }
    if note.trim().is_empty() { fallback.to_string() } else { note.trim().to_string() }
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

fn hidden_command(program: &Path) -> Command {
    let mut command = Command::new(program);
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    command
}

fn find_tool(names: &[&str]) -> Option<PathBuf> {
    names.iter().find_map(|name| search_path(name))
}

fn search_path(file_name: &str) -> Option<PathBuf> {
    let paths = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&paths) {
        if dir.components().any(|component| component.as_os_str() == "WindowsApps") {
            continue;
        }
        let candidate = dir.join(file_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn go_bin(file_name: &str) -> Option<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(gopath) = std::env::var("GOPATH") {
        dirs.push(PathBuf::from(gopath).join("bin"));
    }
    if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        dirs.push(PathBuf::from(&home).join("go").join("bin"));
        dirs.push(PathBuf::from(home).join("sdk").join("go").join("bin"));
    }
    dirs.into_iter().map(|dir| dir.join(file_name)).find(|path| path.is_file())
}

fn path_to_uri(path: &Path) -> String {
    let text = path.to_string_lossy().replace('\\', "/");
    if let Some(rest) = text.strip_prefix("//") {
        format!("file://{rest}")
    } else if text.starts_with('/') {
        format!("file://{text}")
    } else {
        format!("file:///{text}")
    }
}

fn uri_to_path(uri: &str) -> String {
    if !uri.starts_with("file:") {
        return uri.to_string();
    }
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

struct PhpLink {
    child: Child,
    commands: Sender<PhpCmd>,
    interrupt: Mutex<TcpStream>,
    running: Arc<AtomicBool>,
    next_id: Arc<AtomicI64>,
}

enum PhpCmd {
    Resume(&'static str),
    Breakpoints(Vec<DebugPoints>),
    Stack(Sender<Vec<DebugFrame>>),
    Variables(i64, Sender<Vec<DebugVariable>>),
}

fn php_send(link: &PhpLink, command: PhpCmd) -> Result<(), String> {
    link.commands.send(command).map_err(|_| "The debug session ended".to_string())
}

fn php_resume(link: &PhpLink, command: &str) -> Result<(), String> {
    if command == "pause" {
        if link.running.load(Ordering::Relaxed) {
            let id = link.next_id.fetch_add(1, Ordering::Relaxed);
            let mut stream = link.interrupt.lock().map_err(|err| err.to_string())?;
            write_packet(&mut stream, &format!("break -i {id}"))?;
        }
        return Ok(());
    }
    let name = match command {
        "continue" => "run",
        "next" => "step_over",
        "stepIn" => "step_into",
        "stepOut" => "step_out",
        _ => return Err("step is not allowed".to_string()),
    };
    php_send(link, PhpCmd::Resume(name))
}

fn php_stack(link: &PhpLink) -> Result<Vec<DebugFrame>, String> {
    let (sender, receiver) = mpsc::channel();
    php_send(link, PhpCmd::Stack(sender))?;
    receiver.recv_timeout(Duration::from_secs(20)).map_err(|_| "The debugger timed out".to_string())
}

fn php_variables(link: &PhpLink, frame_id: i64) -> Result<Vec<DebugVariable>, String> {
    let (sender, receiver) = mpsc::channel();
    php_send(link, PhpCmd::Variables(frame_id, sender))?;
    receiver.recv_timeout(Duration::from_secs(20)).map_err(|_| "The debugger timed out".to_string())
}

fn start_php(
    app: &AppHandle,
    root: &Path,
    program: &Path,
    breakpoints: &[DebugPoints],
    ended: Arc<AtomicBool>,
) -> Result<PhpLink, String> {
    let php = find_tool(&["php.exe", "php"]).ok_or_else(|| "php was not found".to_string())?;
    let listener = TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0))).map_err(|_| "xdebug was not found".to_string())?;
    let _ = listener.set_nonblocking(true);
    let port = listener.local_addr().map_err(|_| "xdebug was not found".to_string())?.port();
    let work = program.parent().unwrap_or(root);
    let mut command = hidden_command(&php);
    command
        .arg("-d")
        .arg("xdebug.mode=debug")
        .arg("-d")
        .arg("xdebug.start_with_request=yes")
        .arg("-d")
        .arg("xdebug.client_host=127.0.0.1")
        .arg("-d")
        .arg(format!("xdebug.client_port={port}"))
        .arg("-d")
        .arg("xdebug.discover_client_host=0")
        .arg(program)
        .current_dir(work)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = command.spawn().map_err(|_| "php was not found".to_string())?;
    let stdout = child.stdout.take().ok_or_else(|| "php was not found".to_string())?;
    let stderr = child.stderr.take().ok_or_else(|| "php was not found".to_string())?;
    let notes = Arc::new(Mutex::new(String::new()));
    pump_text(app.clone(), stdout, "stdout", notes.clone());
    pump_text(app.clone(), stderr, "stderr", notes);
    let mut stream = match accept_debugger(&listener, &mut child) {
        Ok(stream) => stream,
        Err(err) => return Err(err),
    };
    stream.set_nonblocking(false).map_err(|err| err.to_string())?;
    let interrupt = stream.try_clone().map_err(|err| err.to_string())?;
    read_packet(&mut stream).map_err(|_| "xdebug was not found".to_string())?;
    let next_id = Arc::new(AtomicI64::new(1));
    let ids = Arc::new(Mutex::new(Vec::new()));
    dbgp(&mut stream, &format!("feature_set -i {} -n max_depth -v 1", next_id.fetch_add(1, Ordering::Relaxed)), app)?;
    dbgp(&mut stream, &format!("feature_set -i {} -n max_children -v 32", next_id.fetch_add(1, Ordering::Relaxed)), app)?;
    replace_php_breakpoints(&mut stream, &ids, breakpoints, &next_id, app)?;
    let (sender, receiver) = mpsc::channel();
    let running = Arc::new(AtomicBool::new(false));
    let app_io = app.clone();
    let ended_io = ended.clone();
    let running_io = running.clone();
    let next_io = next_id.clone();
    let ids_io = ids.clone();
    thread::spawn(move || php_session(stream, receiver, ids_io, next_io, running_io, app_io, ended_io));
    sender.send(PhpCmd::Resume("run")).map_err(|_| "The debug session ended".to_string())?;
    Ok(PhpLink { child, commands: sender, interrupt: Mutex::new(interrupt), running, next_id })
}

fn accept_debugger(listener: &TcpListener, child: &mut Child) -> Result<TcpStream, String> {
    let started = Instant::now();
    loop {
        match listener.accept() {
            Ok((stream, addr)) => {
                if addr.ip().is_loopback() {
                    return Ok(stream);
                }
            }
            Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => {
                if started.elapsed() > Duration::from_secs(8) || child.try_wait().ok().flatten().is_some() {
                    let _ = child.kill();
                    return Err("xdebug was not found".to_string());
                }
                thread::sleep(Duration::from_millis(30));
            }
            Err(err) => {
                let _ = child.kill();
                return Err(err.to_string());
            }
        }
    }
}

fn php_session(
    mut stream: TcpStream,
    commands: Receiver<PhpCmd>,
    ids: Arc<Mutex<Vec<String>>>,
    next_id: Arc<AtomicI64>,
    running: Arc<AtomicBool>,
    app: AppHandle,
    ended: Arc<AtomicBool>,
) {
    while !ended.load(Ordering::Relaxed) {
        let command = match commands.recv() {
            Ok(command) => command,
            Err(_) => break,
        };
        let finished = match command {
            PhpCmd::Resume(name) => {
                running.store(true, Ordering::Relaxed);
                let id = next_id.fetch_add(1, Ordering::Relaxed);
                match dbgp(&mut stream, &format!("{name} -i {id}"), &app) {
                    Ok(xml) => php_after_run(&mut stream, &xml, &next_id, &running, &app, &ended),
                    Err(_) => true,
                }
            }
            PhpCmd::Breakpoints(points) => {
                let _ = replace_php_breakpoints(&mut stream, &ids, &points, &next_id, &app);
                false
            }
            PhpCmd::Stack(sender) => {
                let id = next_id.fetch_add(1, Ordering::Relaxed);
                let frames = dbgp(&mut stream, &format!("stack_get -i {id}"), &app).map(|xml| php_frames(&xml)).unwrap_or_default();
                let _ = sender.send(frames);
                false
            }
            PhpCmd::Variables(frame, sender) => {
                let id = next_id.fetch_add(1, Ordering::Relaxed);
                let variables = dbgp(&mut stream, &format!("context_get -i {id} -d {frame} -c 0"), &app)
                    .map(|xml| php_locals(&xml))
                    .unwrap_or_default();
                let _ = sender.send(variables);
                false
            }
        };
        if finished {
            if !ended.swap(true, Ordering::Relaxed) {
                let _ = app.emit(TERMINATED_EVENT, json!({ "code": null }));
            }
            break;
        }
    }
}

fn php_after_run(
    stream: &mut TcpStream,
    xml: &str,
    next_id: &AtomicI64,
    running: &AtomicBool,
    app: &AppHandle,
    ended: &AtomicBool,
) -> bool {
    running.store(false, Ordering::Relaxed);
    if ended.load(Ordering::Relaxed) {
        return true;
    }
    let status = xml_attr(xml, "status").unwrap_or("");
    if status == "break" {
        let id = next_id.fetch_add(1, Ordering::Relaxed);
        let frames = dbgp(stream, &format!("stack_get -i {id}"), app).map(|stack| php_frames(&stack)).unwrap_or_default();
        let frame = frames.first();
        let _ = app.emit(
            STOPPED_EVENT,
            json!({
                "path": frame.map(|item| item.path.as_str()).unwrap_or(""),
                "line": frame.map(|item| item.line).unwrap_or(1),
                "reason": "breakpoint"
            }),
        );
        return false;
    }
    true
}

fn replace_php_breakpoints(
    stream: &mut TcpStream,
    ids: &Mutex<Vec<String>>,
    points: &[DebugPoints],
    next_id: &AtomicI64,
    app: &AppHandle,
) -> Result<(), String> {
    let previous = ids.lock().map_err(|err| err.to_string())?.drain(..).collect::<Vec<_>>();
    for id in previous {
        let transaction = next_id.fetch_add(1, Ordering::Relaxed);
        let _ = dbgp(stream, &format!("breakpoint_remove -i {transaction} -d {id}"), app);
    }
    let mut kept = Vec::new();
    for point in points {
        let uri = path_to_uri(Path::new(&point.path));
        for line in &point.lines {
            let transaction = next_id.fetch_add(1, Ordering::Relaxed);
            let xml = dbgp(stream, &format!("breakpoint_set -i {transaction} -t line -n {line} -f \"{uri}\""), app)?;
            if let Some(id) = xml_attr(&xml, "id") {
                kept.push(id.to_string());
            }
        }
    }
    *ids.lock().map_err(|err| err.to_string())? = kept;
    Ok(())
}

fn dbgp(stream: &mut TcpStream, command: &str, app: &AppHandle) -> Result<String, String> {
    write_packet(stream, command)?;
    loop {
        let xml = read_packet(stream)?;
        if xml.contains("<stream ") {
            if let Some(text) = stream_text(&xml) {
                emit_output(app, "stdout", &text);
            }
            continue;
        }
        if xml.contains("<notify ") {
            continue;
        }
        return Ok(xml);
    }
}

fn write_packet(stream: &mut TcpStream, data: &str) -> Result<(), String> {
    stream.write_all(data.as_bytes()).map_err(|_| "The debug session ended".to_string())?;
    stream.write_all(&[0]).map_err(|_| "The debug session ended".to_string())?;
    stream.flush().map_err(|_| "The debug session ended".to_string())
}

fn read_packet(stream: &mut TcpStream) -> Result<String, String> {
    let mut length = Vec::new();
    loop {
        let mut byte = [0];
        stream.read_exact(&mut byte).map_err(|_| "The debug session ended".to_string())?;
        if byte[0] == 0 {
            break;
        }
        length.push(byte[0]);
        if length.len() > 16 {
            return Err("The debugger failed".to_string());
        }
    }
    let count = std::str::from_utf8(&length).ok().and_then(|text| text.parse().ok()).ok_or_else(|| "The debugger failed".to_string())?;
    let mut data = vec![0; count];
    stream.read_exact(&mut data).map_err(|_| "The debug session ended".to_string())?;
    let mut end = [0];
    stream.read_exact(&mut end).map_err(|_| "The debug session ended".to_string())?;
    Ok(String::from_utf8_lossy(&data).into_owned())
}

fn stream_text(xml: &str) -> Option<String> {
    let encoding = xml_attr(xml, "encoding").unwrap_or("");
    let raw = cdata(xml)?;
    let text = if encoding == "base64" { decode_base64(&raw) } else { raw };
    if text.is_empty() { None } else { Some(text) }
}

fn php_frames(xml: &str) -> Vec<DebugFrame> {
    let mut frames = Vec::new();
    let mut rest = xml;
    while let Some(start) = rest.find("<stack ") {
        let tag_end = rest[start..].find('>').unwrap_or(rest.len() - start);
        let tag = &rest[start..start + tag_end];
        frames.push(DebugFrame {
            id: xml_attr(tag, "level").and_then(|value| value.parse().ok()).unwrap_or(0),
            name: xml_attr(tag, "where").unwrap_or("frame").to_string(),
            path: uri_to_path(xml_attr(tag, "filename").unwrap_or("")),
            line: xml_attr(tag, "lineno").and_then(|value| value.parse().ok()).unwrap_or(1),
        });
        rest = &rest[start + tag_end..];
    }
    frames
}

fn php_locals(xml: &str) -> Vec<DebugVariable> {
    let mut variables = Vec::new();
    let mut rest = xml;
    let mut depth = 0i32;
    while !rest.is_empty() {
        if rest.starts_with("<property ") || rest.starts_with("<property>") {
            if depth == 0 {
                if let Some((variable, size)) = take_property(rest) {
                    variables.push(variable);
                    rest = &rest[size.min(rest.len())..];
                    continue;
                }
            }
            depth += 1;
        } else if rest.starts_with("</property>") {
            depth = depth.saturating_sub(1);
            rest = &rest["</property>".len()..];
            continue;
        }
        rest = &rest[1..];
    }
    variables.truncate(200);
    variables
}

fn take_property(xml: &str) -> Option<(DebugVariable, usize)> {
    let header_end = xml.find('>')?;
    let header = &xml[..=header_end];
    let name = xml_attr(header, "name").unwrap_or("").to_string();
    if name.is_empty() {
        return None;
    }
    let type_name = xml_attr(header, "type").unwrap_or("").to_string();
    let children = xml_attr(header, "numchildren").unwrap_or("0");
    if header.ends_with("/>") {
        let value = if children != "0" { format!("{type_name}({children})") } else { String::new() };
        return Some((DebugVariable { name, value, type_name }, header.len()));
    }
    let inner_start = header_end + 1;
    let mut depth = 1;
    let mut index = inner_start;
    while index < xml.len() {
        if xml[index..].starts_with("<property ") || xml[index..].starts_with("<property>") {
            depth += 1;
            index += "<property".len();
            continue;
        }
        if xml[index..].starts_with("</property>") {
            depth -= 1;
            if depth == 0 {
                let inner = &xml[inner_start..index];
                let value = if children != "0" {
                    format!("{type_name}({children})")
                } else {
                    let raw = cdata(inner).unwrap_or_else(|| inner.trim().to_string());
                    if xml_attr(header, "encoding") == Some("base64") { decode_base64(&raw) } else { raw }
                };
                return Some((DebugVariable { name, value, type_name }, index + "</property>".len()));
            }
            index += "</property>".len();
            continue;
        }
        index += 1;
    }
    None
}

fn cdata(xml: &str) -> Option<String> {
    let start = xml.find("<![CDATA[")? + "<![CDATA[".len();
    let end = xml[start..].find("]]>")? + start;
    Some(xml[start..end].to_string())
}

fn xml_attr<'a>(xml: &'a str, name: &str) -> Option<&'a str> {
    let key = format!("{name}=\"");
    let start = xml.find(&key)? + key.len();
    let end = xml[start..].find('"')? + start;
    Some(&xml[start..end])
}

fn decode_base64(text: &str) -> String {
    fn value(byte: u8) -> Option<u8> {
        match byte {
            b'A'..=b'Z' => Some(byte - b'A'),
            b'a'..=b'z' => Some(byte - b'a' + 26),
            b'0'..=b'9' => Some(byte - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let bytes = text.as_bytes();
    let mut decoded = Vec::new();
    let mut index = 0;
    while index + 3 < bytes.len() {
        let (Some(first), Some(second)) = (value(bytes[index]), value(bytes[index + 1])) else {
            return text.to_string();
        };
        decoded.push((first << 2) | (second >> 4));
        if bytes[index + 2] != b'=' {
            let Some(third) = value(bytes[index + 2]) else {
                return text.to_string();
            };
            decoded.push((second << 4) | (third >> 2));
            if bytes[index + 3] != b'=' {
                let Some(fourth) = value(bytes[index + 3]) else {
                    return text.to_string();
                };
                decoded.push((third << 6) | fourth);
            }
        }
        index += 4;
    }
    String::from_utf8_lossy(&decoded).into_owned()
}

#[cfg(test)]
mod tests {
    use super::{adapter_noise, delve_addr, grouped_variable, inspector_url, php_frames, php_locals, visible_inspector_text};

    #[test]
    fn reads_the_local_inspector_url() {
        let text = "Debugger listening on ws://127.0.0.1:9229/8f0e\nFor help, see: https://nodejs.org/en/docs/inspector\n";
        assert_eq!(inspector_url(text), Some("ws://127.0.0.1:9229/8f0e"));
    }

    #[test]
    fn rejects_a_remote_inspector_url() {
        assert_eq!(inspector_url("ws://example.com:9229/abc"), None);
    }

    #[test]
    fn reads_the_local_delve_address() {
        assert_eq!(delve_addr("DAP server listening at: 127.0.0.1:50465\n"), Some("127.0.0.1:50465".to_string()));
    }

    #[test]
    fn rejects_a_remote_delve_address() {
        assert_eq!(delve_addr("DAP server listening at: 0.0.0.0:50465\n"), None);
    }

    #[test]
    fn hides_adapter_names_and_keeps_program_output() {
        assert!(adapter_noise("ptvsd"));
        assert!(adapter_noise("debugpy\n"));
        assert!(!adapter_noise("lines [('pen', 2)]\n"));
        assert!(grouped_variable("special variables"));
        assert!(grouped_variable("function variables"));
        assert!(!grouped_variable("lines"));
        assert_eq!(visible_inspector_text("Debugger attached.\n"), "");
        assert_eq!(visible_inspector_text("boom\n"), "boom\n");
    }

    #[test]
    fn reads_php_stack_and_locals() {
        let stack = r#"<response command="stack_get"><stack where="order_total" level="0" filename="file:///C:/work/sandbox.php" lineno="12"></stack></response>"#;
        let frames = php_frames(stack);
        assert_eq!(frames.len(), 1);
        assert_eq!(frames[0].name, "order_total");
        assert_eq!(frames[0].line, 12);
        assert!(frames[0].path.ends_with("sandbox.php"));
        let locals = r#"<response><property name="$total" type="int"><![CDATA[0]]></property><property name="$line" type="array" numchildren="2"><property name="0" type="string" encoding="base64"><![CDATA[cGVu]]></property><property name="1" type="int"><![CDATA[2]]></property></property><property name="$item" type="string" encoding="base64"><![CDATA[cGVu]]></property></response>"#;
        let variables = php_locals(locals);
        assert_eq!(variables.len(), 3);
        assert_eq!(variables[0].name, "$total");
        assert_eq!(variables[0].value, "0");
        assert_eq!(variables[1].value, "array(2)");
        assert_eq!(variables[2].value, "pen");
    }
}
