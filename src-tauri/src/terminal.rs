use base64::Engine;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize, SlavePty};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};

const OUTPUT_EVENT: &str = "terminal-output";
const EXIT_EVENT: &str = "terminal-exit";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ShellProgram {
    pub program: &'static str,
    pub args: &'static [&'static str],
}

pub fn resolve_shell(name: &str) -> Result<ShellProgram, String> {
    if cfg!(windows) {
        return match name {
            "powershell" => Ok(ShellProgram {
                program: "powershell.exe",
                args: &["-NoLogo", "-NoExit"],
            }),
            "cmd" => Ok(ShellProgram {
                program: "cmd.exe",
                args: &[],
            }),
            other => Err(format!("shell is not allowed: {other}")),
        };
    }
    match name {
        "bash" => Ok(ShellProgram {
            program: "bash",
            args: &[],
        }),
        "sh" => Ok(ShellProgram {
            program: "sh",
            args: &[],
        }),
        "zsh" => Ok(ShellProgram {
            program: "zsh",
            args: &[],
        }),
        other => Err(format!("shell is not allowed: {other}")),
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalOutput {
    id: u64,
    data: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalExit {
    id: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedTerminal {
    pub id: u64,
}

struct Session {
    writer: Box<dyn Write + Send>,
    master: Box<dyn MasterPty + Send>,
    _slave: Box<dyn SlavePty + Send>,
    child: Box<dyn Child + Send + Sync>,
}

pub struct TerminalManager {
    next_id: u64,
    sessions: HashMap<u64, Session>,
}

impl TerminalManager {
    pub fn new() -> Self {
        Self {
            next_id: 1,
            sessions: HashMap::new(),
        }
    }

    pub fn open(
        &mut self,
        app: AppHandle,
        shell: &str,
        cwd: Option<&Path>,
    ) -> Result<OpenedTerminal, String> {
        let program = resolve_shell(shell)?;
        let directory = match cwd {
            Some(path) if path.is_dir() => path.to_path_buf(),
            Some(path) => return Err(format!("not a directory: {}", path.display())),
            None => default_cwd()?,
        };

        let size = PtySize {
            rows: 24,
            cols: 80,
            pixel_width: 0,
            pixel_height: 0,
        };
        let pair = native_pty_system()
            .openpty(size)
            .map_err(|err| err.to_string())?;

        let mut command = CommandBuilder::new(program.program);
        command.args(program.args);
        command.cwd(&directory);
        if !cfg!(windows) {
            command.env("TERM", "xterm-256color");
            command.env("COLORTERM", "truecolor");
        }
        let child = pair
            .slave
            .spawn_command(command)
            .map_err(|err| err.to_string())?;
        let reader = pair
            .master
            .try_clone_reader()
            .map_err(|err| err.to_string())?;
        let writer = pair.master.take_writer().map_err(|err| err.to_string())?;

        let id = self.next_id;
        self.next_id += 1;
        self.sessions.insert(
            id,
            Session {
                writer,
                master: pair.master,
                _slave: pair.slave,
                child,
            },
        );
        spawn_reader(app, id, reader);
        Ok(OpenedTerminal { id })
    }

    pub fn write(&mut self, id: u64, data: &str) -> Result<(), String> {
        let session = self
            .sessions
            .get_mut(&id)
            .ok_or_else(|| "no such terminal".to_string())?;
        session
            .writer
            .write_all(data.as_bytes())
            .map_err(|err| err.to_string())?;
        session.writer.flush().map_err(|err| err.to_string())
    }

    pub fn resize(&mut self, id: u64, rows: u16, cols: u16) -> Result<(), String> {
        let session = self
            .sessions
            .get(&id)
            .ok_or_else(|| "no such terminal".to_string())?;
        session
            .master
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|err| err.to_string())
    }

    pub fn close(&mut self, id: u64) -> Result<(), String> {
        let Some(mut session) = self.sessions.remove(&id) else {
            return Ok(());
        };
        let _ = session.child.kill();
        let _ = session.child.wait();
        Ok(())
    }
}

fn spawn_reader(app: AppHandle, id: u64, mut reader: Box<dyn Read + Send>) {
    std::thread::spawn(move || {
        let mut buffer = [0u8; 4096];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) => break,
                Ok(count) => {
                    let data = base64::engine::general_purpose::STANDARD.encode(&buffer[..count]);
                    let _ = app.emit(OUTPUT_EVENT, TerminalOutput { id, data });
                }
                Err(_) => break,
            }
        }
        let _ = app.emit(EXIT_EVENT, TerminalExit { id });
    });
}

fn default_cwd() -> Result<PathBuf, String> {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .filter(|path| path.is_dir())
        .ok_or_else(|| "could not resolve the user profile".to_string())
}
