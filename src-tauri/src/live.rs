use std::fs::{self, File};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

const RELOAD_SCRIPT: &str =
    "<script>new EventSource(\"/__quark__/events\").onmessage=()=>location.reload()</script>";

pub struct LiveServer {
    inner: Option<Running>,
}

struct Running {
    port: u16,
    root: PathBuf,
    generation: Arc<AtomicU64>,
    stop: Arc<AtomicBool>,
}

impl LiveServer {
    pub fn new() -> Self {
        Self { inner: None }
    }

    pub fn port(&self) -> Option<u16> {
        self.inner.as_ref().map(|running| running.port)
    }

    pub fn touch(&self) {
        if let Some(running) = &self.inner {
            running.generation.fetch_add(1, Ordering::Relaxed);
        }
    }

    pub fn stop(&mut self) {
        if let Some(running) = self.inner.take() {
            running.stop.store(true, Ordering::Relaxed);
        }
    }

    pub fn start(&mut self, root: PathBuf) -> Result<u16, String> {
        let root = root.canonicalize().map_err(|err| err.to_string())?;
        if let Some(running) = &self.inner {
            if running.root == root {
                return Ok(running.port);
            }
        }
        self.stop();
        let (listener, port) = bind_listener().map_err(|err| format!("Could not start the live server: {err}"))?;
        let generation = Arc::new(AtomicU64::new(0));
        let stop = Arc::new(AtomicBool::new(false));
        let thread_root = root.clone();
        let thread_generation = Arc::clone(&generation);
        let thread_stop = Arc::clone(&stop);
        thread::spawn(move || accept_loop(listener, thread_root, thread_generation, thread_stop));
        self.inner = Some(Running {
            port,
            root,
            generation,
            stop,
        });
        Ok(port)
    }
}

impl Drop for LiveServer {
    fn drop(&mut self) {
        self.stop();
    }
}

fn bind_listener() -> std::io::Result<(TcpListener, u16)> {
    if let Ok(listener) = TcpListener::bind(("127.0.0.1", 5500)) {
        return Ok((listener, 5500));
    }
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    let port = listener.local_addr()?.port();
    Ok((listener, port))
}

fn accept_loop(listener: TcpListener, root: PathBuf, generation: Arc<AtomicU64>, stop: Arc<AtomicBool>) {
    let _ = listener.set_nonblocking(true);
    while !stop.load(Ordering::Relaxed) {
        match listener.accept() {
            Ok((stream, _)) => {
                let root = root.clone();
                let generation = Arc::clone(&generation);
                let stop = Arc::clone(&stop);
                let port = listener.local_addr().map(|addr| addr.port()).unwrap_or(0);
                thread::spawn(move || handle_client(stream, root, generation, stop, port));
            }
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(50));
            }
            Err(_) => break,
        }
    }
}

fn handle_client(mut stream: TcpStream, root: PathBuf, generation: Arc<AtomicU64>, stop: Arc<AtomicBool>, port: u16) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
    let Some(request) = read_request(&mut stream) else {
        return;
    };
    let mut parts = request.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("/");
    if !host_allowed(&request, port) {
        let _ = write_bytes(&mut stream, 421, "Misdirected Request", "text/plain; charset=utf-8", b"Unknown host", method == "HEAD");
        return;
    }
    if method != "GET" && method != "HEAD" {
        let _ = write_bytes(&mut stream, 405, "Method Not Allowed", "text/plain; charset=utf-8", b"Method not allowed", true);
        return;
    }
    let path = target.split('?').next().unwrap_or("/");
    if path == "/__quark__/events" {
        if method == "GET" {
            serve_events(&mut stream, &generation, &stop);
        }
        return;
    }
    match prepare(&root, path) {
        Prepared::Bytes { status, reason, mime, body } => {
            let _ = write_bytes(&mut stream, status, reason, mime, &body, method == "HEAD");
        }
        Prepared::File { mime, path } => {
            let _ = write_file(&mut stream, mime, &path, method == "HEAD");
        }
        Prepared::Redirect(location) => {
            let header = format!(
                "HTTP/1.1 302 Found\r\nLocation: {location}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            );
            let _ = stream.write_all(header.as_bytes());
        }
    }
}

fn read_request(stream: &mut TcpStream) -> Option<String> {
    let mut buffer = [0u8; 8192];
    let mut filled = 0;
    loop {
        if filled == buffer.len() {
            return None;
        }
        match stream.read(&mut buffer[filled..]) {
            Ok(0) => return None,
            Ok(count) => {
                filled += count;
                if let Some(end) = find_header_end(&buffer[..filled]) {
                    return String::from_utf8(buffer[..end].to_vec()).ok();
                }
            }
            Err(_) => return None,
        }
    }
}

fn host_allowed(request: &str, port: u16) -> bool {
    let Some(host) = request.lines().skip(1).find_map(|line| {
        let (name, value) = line.split_once(':')?;
        name.trim().eq_ignore_ascii_case("host").then(|| value.trim().to_ascii_lowercase())
    }) else {
        return false;
    };
    ["127.0.0.1", "localhost", "[::1]"]
        .iter()
        .any(|name| host == *name || host == format!("{name}:{port}"))
}

fn find_header_end(buffer: &[u8]) -> Option<usize> {
    buffer.windows(4).position(|window| window == b"\r\n\r\n")
}

fn serve_events(stream: &mut TcpStream, generation: &AtomicU64, stop: &AtomicBool) {
    let mut seen = generation.load(Ordering::Relaxed);
    if stream
        .write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: keep-alive\r\n\r\n")
        .is_err()
    {
        return;
    }
    let _ = stream.flush();
    let mut ticks = 0u32;
    while !stop.load(Ordering::Relaxed) {
        let current = generation.load(Ordering::Relaxed);
        if current != seen {
            seen = current;
            if stream.write_all(b"data: reload\n\n").is_err() || stream.flush().is_err() {
                break;
            }
        } else {
            ticks += 1;
            if ticks >= 75 {
                ticks = 0;
                if stream.write_all(b": ping\n\n").is_err() || stream.flush().is_err() {
                    break;
                }
            }
            thread::sleep(Duration::from_millis(200));
        }
    }
}

enum Prepared {
    Bytes { status: u16, reason: &'static str, mime: &'static str, body: Vec<u8> },
    File { mime: &'static str, path: PathBuf },
    Redirect(String),
}

fn prepare(root: &Path, url_path: &str) -> Prepared {
    let Some(joined) = safe_join(root, url_path) else {
        return text(403, "Forbidden", "That path is outside the folder.");
    };
    if !joined.exists() {
        return text(404, "Not Found", "Not found.");
    }
    let Ok(canonical) = joined.canonicalize() else {
        return text(404, "Not Found", "Not found.");
    };
    if !canonical.starts_with(root) {
        return text(403, "Forbidden", "That path is outside the folder.");
    }
    if canonical.is_dir() {
        if !url_path.ends_with('/') {
            return Prepared::Redirect(format!("{}/", url_path.trim_end_matches('/')));
        }
        for index_name in ["index.html", "index.htm"] {
            let index = canonical.join(index_name);
            if index.is_file() {
                return html_file(&index);
            }
        }
        return Prepared::Bytes {
            status: 200,
            reason: "OK",
            mime: "text/html; charset=utf-8",
            body: directory_listing(&canonical, url_path).into_bytes(),
        };
    }
    if is_html(&canonical) {
        return html_file(&canonical);
    }
    Prepared::File {
        mime: mime_for(&canonical),
        path: canonical,
    }
}

fn html_file(path: &Path) -> Prepared {
    match fs::read(path) {
        Ok(bytes) if bytes.len() <= 8_000_000 => {
            let html = String::from_utf8_lossy(&bytes);
            Prepared::Bytes {
                status: 200,
                reason: "OK",
                mime: "text/html; charset=utf-8",
                body: inject_reload(&html).into_bytes(),
            }
        }
        Ok(_) => Prepared::File {
            mime: "text/html; charset=utf-8",
            path: path.to_path_buf(),
        },
        Err(error) => text(500, "Error", &error.to_string()),
    }
}

fn text(status: u16, reason: &'static str, message: &str) -> Prepared {
    Prepared::Bytes {
        status,
        reason,
        mime: "text/plain; charset=utf-8",
        body: message.as_bytes().to_vec(),
    }
}

fn directory_listing(dir: &Path, url_path: &str) -> String {
    let mut rows = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.eq_ignore_ascii_case(".git") || name.eq_ignore_ascii_case("node_modules") {
                continue;
            }
            let is_dir = entry.path().is_dir();
            rows.push((is_dir, name));
        }
    }
    rows.sort_by(|left, right| right.0.cmp(&left.0).then_with(|| left.1.to_ascii_lowercase().cmp(&right.1.to_ascii_lowercase())));
    let mut html = String::from("<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Index</title></head><body><h1>Index</h1><ul>");
    if url_path != "/" {
        html.push_str("<li><a href=\"../\">..</a></li>");
    }
    for (is_dir, name) in rows {
        let href = format!("{}{}", percent_encode(&name), if is_dir { "/" } else { "" });
        let label = escape_html(&name);
        html.push_str(&format!("<li><a href=\"{href}\">{label}</a></li>"));
    }
    html.push_str("</ul>");
    html.push_str(RELOAD_SCRIPT);
    html.push_str("</body></html>");
    html
}

fn inject_reload(html: &str) -> String {
    let lower = html.to_ascii_lowercase();
    if let Some(index) = lower.rfind("</body>") {
        let mut out = String::with_capacity(html.len() + RELOAD_SCRIPT.len());
        out.push_str(&html[..index]);
        out.push_str(RELOAD_SCRIPT);
        out.push_str(&html[index..]);
        return out;
    }
    format!("{html}{RELOAD_SCRIPT}")
}

fn safe_join(root: &Path, url_path: &str) -> Option<PathBuf> {
    let decoded = percent_decode(url_path)?;
    if decoded.contains('\\') || decoded.contains('\0') {
        return None;
    }
    let mut out = root.to_path_buf();
    for part in decoded.split('/') {
        if part.is_empty() || part == "." {
            continue;
        }
        if part == ".." {
            return None;
        }
        out.push(part);
    }
    Some(out)
}

fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[index + 1..index + 3]).ok()?;
            let value = u8::from_str_radix(hex, 16).ok()?;
            if value == 0 {
                return None;
            }
            out.push(value);
            index += 3;
        } else {
            out.push(bytes[index]);
            index += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn percent_encode(text: &str) -> String {
    let mut out = String::new();
    for byte in text.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => out.push(byte as char),
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

fn escape_html(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn is_html(path: &Path) -> bool {
    match path.extension().and_then(|ext| ext.to_str()) {
        Some(ext) => {
            let ext = ext.to_ascii_lowercase();
            ext == "html" || ext == "htm"
        }
        None => false,
    }
}

fn mime_for(path: &Path) -> &'static str {
    match path.extension().and_then(|ext| ext.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "txt" | "md" => "text/plain; charset=utf-8",
        "xml" => "application/xml",
        "pdf" => "application/pdf",
        "wasm" => "application/wasm",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "mp3" => "audio/mpeg",
        _ => "application/octet-stream",
    }
}

fn write_bytes(stream: &mut TcpStream, status: u16, reason: &str, mime: &str, body: &[u8], head: bool) -> std::io::Result<()> {
    let header = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(header.as_bytes())?;
    if !head {
        stream.write_all(body)?;
    }
    Ok(())
}

fn write_file(stream: &mut TcpStream, mime: &str, path: &Path, head: bool) -> std::io::Result<()> {
    let file = File::open(path)?;
    let length = file.metadata()?.len();
    let header = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: {mime}\r\nContent-Length: {length}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n"
    );
    stream.write_all(header.as_bytes())?;
    if !head {
        let mut file = file;
        std::io::copy(&mut file, stream)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_header_must_be_local() {
        let request = |host: &str| format!("GET / HTTP/1.1\r\nHost: {host}\r\nAccept: */*");
        assert!(host_allowed(&request("127.0.0.1:5500"), 5500));
        assert!(host_allowed(&request("localhost:5500"), 5500));
        assert!(host_allowed(&request("LOCALHOST:5500"), 5500));
        assert!(!host_allowed(&request("evil.example:5500"), 5500));
        assert!(!host_allowed(&request("127.0.0.1:5501"), 5500));
        assert!(!host_allowed("GET / HTTP/1.1\r\nAccept: */*", 5500));
    }
}
