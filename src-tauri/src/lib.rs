mod debug;
mod editorconfig;
mod extensions;
mod git;
mod history;
mod live;
mod lsp;
mod marketplace;
mod terminal;
mod update;
mod workspace;

use base64::Engine;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager, State, Url, Webview};
use extensions::InstalledExtension;
use history::HistoryEntry;
use terminal::OpenedTerminal;
use tauri_plugin_opener::OpenerExt;
use workspace::{
    DirEntry, FileStamp, MatchOptions, ReplaceMatch, ReplaceResult, SearchMatch, Workspace,
};

struct AppState {
    workspace: Mutex<Workspace>,
    terminals: Mutex<terminal::TerminalManager>,
    language_servers: Mutex<lsp::LspManager>,
    live: Mutex<live::LiveServer>,
    debug: Mutex<debug::DebugManager>,
}

fn stop_live(state: &AppState) {
    if let Ok(mut live) = state.live.lock() {
        live.stop();
    }
}

fn touch_live(state: &AppState) {
    if let Ok(live) = state.live.lock() {
        live.touch();
    }
}

fn changed<T>(state: &AppState, result: Result<T, String>) -> Result<T, String> {
    if result.is_ok() {
        touch_live(state);
    }
    result
}

#[tauri::command]
fn set_workspace(state: State<AppState>, path: String) -> Result<Vec<DirEntry>, String> {
    stop_live(&state);
    let entries = {
        let mut workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.set_root(Path::new(&path))?
    };
    if let Ok(mut servers) = state.language_servers.lock() {
        servers.shutdown();
    }
    if let Ok(mut debug) = state.debug.lock() {
        debug.stop();
    }
    Ok(entries)
}

#[tauri::command]
fn clear_workspace(state: State<AppState>) -> Result<(), String> {
    stop_live(&state);
    {
        let mut workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.clear_root();
    }
    if let Ok(mut servers) = state.language_servers.lock() {
        servers.shutdown();
    }
    if let Ok(mut debug) = state.debug.lock() {
        debug.stop();
    }
    Ok(())
}

#[tauri::command]
fn allow_file(state: State<AppState>, path: String) -> Result<String, String> {
    let mut workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    workspace.allow_file(Path::new(&path))
}

#[tauri::command]
fn list_dir(state: State<AppState>, path: String) -> Result<Vec<DirEntry>, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    workspace.list(Path::new(&path))
}

#[tauri::command]
fn read_file(state: State<AppState>, path: String) -> Result<String, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    workspace.read(Path::new(&path))
}

#[tauri::command]
fn read_file_base64(state: State<AppState>, path: String) -> Result<String, String> {
    let bytes = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.read_bytes(Path::new(&path))?
    };
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[tauri::command]
fn write_file(state: State<AppState>, path: String, contents: String) -> Result<(), String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.write(Path::new(&path), &contents)
    };
    changed(&state, result)
}

#[tauri::command]
fn create_file(state: State<AppState>, path: String) -> Result<String, String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.create_file(Path::new(&path))
    };
    changed(&state, result)
}

#[tauri::command]
fn create_dir(state: State<AppState>, path: String) -> Result<String, String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.create_dir(Path::new(&path))
    };
    changed(&state, result)
}

#[tauri::command]
fn format_rust(source: String) -> Result<String, String> {
    workspace::format_rust(&source)
}

#[tauri::command]
fn terminal_open(
    app: AppHandle,
    state: State<AppState>,
    shell: String,
    cwd: Option<String>,
) -> Result<OpenedTerminal, String> {
    let workspace_root = state
        .workspace
        .lock()
        .map_err(|err| err.to_string())?
        .root_path();
    let directory = cwd
        .as_deref()
        .map(Path::new)
        .or(workspace_root.as_deref());
    let mut terminals = state.terminals.lock().map_err(|err| err.to_string())?;
    terminals.open(app, &shell, directory)
}

#[tauri::command]
fn terminal_write(state: State<AppState>, id: u64, data: String) -> Result<(), String> {
    let mut terminals = state.terminals.lock().map_err(|err| err.to_string())?;
    terminals.write(id, &data)
}

#[tauri::command]
fn terminal_resize(state: State<AppState>, id: u64, rows: u16, cols: u16) -> Result<(), String> {
    let mut terminals = state.terminals.lock().map_err(|err| err.to_string())?;
    terminals.resize(id, rows, cols)
}

#[tauri::command]
fn terminal_close(state: State<AppState>, id: u64) -> Result<(), String> {
    let mut terminals = state.terminals.lock().map_err(|err| err.to_string())?;
    terminals.close(id)
}

fn search_options(case_sensitive: bool, whole_word: bool, regex: bool) -> MatchOptions {
    MatchOptions {
        case_sensitive,
        whole_word,
        regex,
    }
}

#[tauri::command]
fn search_workspace(
    state: State<AppState>,
    query: String,
    case_sensitive: bool,
    whole_word: bool,
    regex: bool,
) -> Result<Vec<SearchMatch>, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    workspace.search(&query, search_options(case_sensitive, whole_word, regex))
}

#[tauri::command]
fn list_workspace_files(state: State<AppState>) -> Result<Vec<String>, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    workspace.list_files()
}

#[tauri::command]
fn rename_path(state: State<AppState>, from: String, to: String) -> Result<String, String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.rename_path(Path::new(&from), Path::new(&to))
    };
    changed(&state, result)
}

#[tauri::command]
fn duplicate_path(state: State<AppState>, from: String, to: String) -> Result<String, String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.duplicate_path(Path::new(&from), Path::new(&to))
    };
    changed(&state, result)
}

#[tauri::command]
fn import_dropped(
    state: State<AppState>,
    sources: Vec<String>,
    destination: String,
) -> Result<workspace::ImportResult, String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        let sources = sources.iter().map(PathBuf::from).collect::<Vec<_>>();
        workspace.import_dropped(&sources, Path::new(&destination))
    };
    changed(&state, result)
}

#[tauri::command]
fn delete_path(state: State<AppState>, path: String) -> Result<(), String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.delete_path(Path::new(&path))
    };
    changed(&state, result)
}

#[tauri::command]
fn file_stamp(state: State<AppState>, path: String) -> Result<FileStamp, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    workspace.file_stamp(Path::new(&path))
}

#[tauri::command]
fn git_status(state: State<AppState>) -> Result<Vec<git::GitChange>, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::status(&workspace)
}

#[tauri::command]
fn git_diff(state: State<AppState>, path: String) -> Result<String, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::diff(&workspace, Path::new(&path))
}

#[tauri::command]
fn git_add(state: State<AppState>, path: String) -> Result<(), String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::stage(&workspace, Path::new(&path))
}

#[tauri::command]
fn git_unstage(state: State<AppState>, path: String) -> Result<(), String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::unstage(&workspace, Path::new(&path))
}

#[tauri::command]
fn git_discard(state: State<AppState>, path: String) -> Result<(), String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        git::discard(&workspace, Path::new(&path))
    };
    changed(&state, result)
}

#[tauri::command]
fn git_commit(state: State<AppState>, message: String) -> Result<(), String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::commit(&workspace, &message)
}

#[tauri::command]
fn git_blame(state: State<AppState>, path: String, line: u32) -> Result<git::BlameLine, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::blame(&workspace, Path::new(&path), line)
}

#[tauri::command]
fn git_branches(state: State<AppState>) -> Result<git::GitBranches, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::branches(&workspace)
}

#[tauri::command]
fn git_checkout(state: State<AppState>, name: String) -> Result<(), String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        git::checkout(&workspace, &name)
    };
    changed(&state, result)
}

#[tauri::command]
fn git_log(state: State<AppState>) -> Result<Vec<git::GitLogEntry>, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::log(&workspace)
}

#[tauri::command]
fn git_push(
    state: State<AppState>,
    username: Option<String>,
    secret: Option<String>,
    remember: Option<bool>,
) -> Result<String, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::push(&workspace, git_login(username, secret, remember))
}

#[tauri::command]
fn git_pull(
    state: State<AppState>,
    username: Option<String>,
    secret: Option<String>,
    remember: Option<bool>,
) -> Result<String, String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        git::pull(&workspace, git_login(username, secret, remember))
    };
    changed(&state, result)
}

#[tauri::command]
fn git_create_branch(state: State<AppState>, name: String) -> Result<(), String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        git::create_branch(&workspace, &name)
    };
    changed(&state, result)
}

#[tauri::command]
fn git_delete_branch(state: State<AppState>, name: String) -> Result<(), String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::delete_branch(&workspace, &name)
}

#[tauri::command]
fn git_publish(
    state: State<AppState>,
    username: Option<String>,
    secret: Option<String>,
    remember: Option<bool>,
) -> Result<String, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::publish(&workspace, git_login(username, secret, remember))
}

#[tauri::command]
fn git_abort_merge(state: State<AppState>) -> Result<(), String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        git::abort_merge(&workspace)
    };
    changed(&state, result)
}

#[tauri::command]
fn git_head_file(state: State<AppState>, path: String) -> Result<String, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::file_at_head(&workspace, Path::new(&path))
}

#[tauri::command]
fn git_index_file(state: State<AppState>, path: String) -> Result<String, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::file_at_index(&workspace, Path::new(&path))
}

#[tauri::command]
fn git_merge(state: State<AppState>, name: String) -> Result<String, String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        git::merge(&workspace, &name)
    };
    touch_live(&state);
    result
}

#[tauri::command]
fn git_take_side(state: State<AppState>, path: String, side: String) -> Result<(), String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        git::take_side(&workspace, Path::new(&path), &side)
    };
    touch_live(&state);
    result
}

#[tauri::command]
fn git_fetch(
    state: State<AppState>,
    username: Option<String>,
    secret: Option<String>,
    remember: Option<bool>,
) -> Result<String, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::fetch(&workspace, git_login(username, secret, remember))
}

fn git_login(username: Option<String>, secret: Option<String>, remember: Option<bool>) -> Option<git::GitLogin> {
    match (username, secret) {
        (Some(username), Some(secret)) if !username.trim().is_empty() && !secret.is_empty() => Some(git::GitLogin {
            username,
            secret,
            remember: remember.unwrap_or(true),
        }),
        _ => None,
    }
}

#[tauri::command]
fn git_stash(state: State<AppState>) -> Result<String, String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        git::stash(&workspace)
    };
    touch_live(&state);
    result
}

#[tauri::command]
fn git_stash_list(state: State<AppState>) -> Result<Vec<git::GitStash>, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    git::stash_list(&workspace)
}

#[tauri::command]
fn git_stash_pop(state: State<AppState>, name: String) -> Result<String, String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        git::stash_pop(&workspace, &name)
    };
    touch_live(&state);
    result
}

#[tauri::command]
fn replace_preview(
    state: State<AppState>,
    query: String,
    replacement: String,
    case_sensitive: bool,
    whole_word: bool,
    regex: bool,
) -> Result<Vec<ReplaceMatch>, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    workspace.replace_preview(
        &query,
        &replacement,
        search_options(case_sensitive, whole_word, regex),
    )
}

#[tauri::command]
fn replace_apply(
    state: State<AppState>,
    query: String,
    replacement: String,
    skip: Vec<String>,
    case_sensitive: bool,
    whole_word: bool,
    regex: bool,
) -> Result<ReplaceResult, String> {
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.replace_apply(
            &query,
            &replacement,
            &skip,
            search_options(case_sensitive, whole_word, regex),
        )
    };
    changed(&state, result)
}

#[tauri::command]
fn parse_editorconfig(source: String) -> editorconfig::EditorConfig {
    editorconfig::parse_editorconfig(&source)
}

#[tauri::command]
fn lsp_open(
    app: AppHandle,
    state: State<AppState>,
    path: String,
    language: String,
    text: String,
    version: i64,
) -> Result<lsp::LspOpenResult, String> {
    let root = state
        .workspace
        .lock()
        .map_err(|err| err.to_string())?
        .root_path()
        .ok_or_else(|| "No workspace open".to_string())?;
    let mut servers = state.language_servers.lock().map_err(|err| err.to_string())?;
    servers.open(&app, &root, &path, &language, &text, version)
}

#[tauri::command]
fn lsp_change(
    state: State<AppState>,
    path: String,
    language: String,
    text: String,
    version: i64,
) -> Result<(), String> {
    let servers = state.language_servers.lock().map_err(|err| err.to_string())?;
    servers.change(&path, &language, &text, version)
}

#[tauri::command]
fn lsp_save(
    state: State<AppState>,
    path: String,
    language: String,
    text: String,
) -> Result<(), String> {
    let servers = state.language_servers.lock().map_err(|err| err.to_string())?;
    servers.save(&path, &language, &text)
}

#[tauri::command]
fn lsp_close(state: State<AppState>, path: String, language: String) -> Result<(), String> {
    let servers = state.language_servers.lock().map_err(|err| err.to_string())?;
    servers.close(&path, &language)
}

#[tauri::command]
fn debug_start(
    app: AppHandle,
    state: State<AppState>,
    path: String,
    language: String,
    breakpoints: Vec<debug::DebugPoints>,
) -> Result<(), String> {
    let root = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.root_path().ok_or_else(|| "No workspace open".to_string())?
    };
    let mut session = state.debug.lock().map_err(|err| err.to_string())?;
    session.start(&app, &root, &path, &language, &breakpoints)
}

#[tauri::command]
fn debug_stop(state: State<AppState>) -> Result<(), String> {
    state.debug.lock().map_err(|err| err.to_string())?.stop();
    Ok(())
}

#[tauri::command]
fn debug_continue(state: State<AppState>) -> Result<(), String> {
    state.debug.lock().map_err(|err| err.to_string())?.resume("continue")
}

#[tauri::command]
fn debug_step(state: State<AppState>, kind: String) -> Result<(), String> {
    let command = match kind.as_str() {
        "over" => "next",
        "in" => "stepIn",
        "out" => "stepOut",
        _ => return Err("step is not allowed".to_string()),
    };
    state.debug.lock().map_err(|err| err.to_string())?.resume(command)
}

#[tauri::command]
fn debug_pause(state: State<AppState>) -> Result<(), String> {
    state.debug.lock().map_err(|err| err.to_string())?.resume("pause")
}

#[tauri::command]
fn debug_breakpoints(state: State<AppState>, breakpoints: Vec<debug::DebugPoints>) -> Result<(), String> {
    let root = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.root_path().ok_or_else(|| "No workspace open".to_string())?
    };
    let mut session = state.debug.lock().map_err(|err| err.to_string())?;
    session.set_breakpoints(&root, &breakpoints)
}

#[tauri::command]
fn debug_stack(state: State<AppState>) -> Result<Vec<debug::DebugFrame>, String> {
    state.debug.lock().map_err(|err| err.to_string())?.stack()
}

#[tauri::command]
fn debug_variables(state: State<AppState>, frame_id: i64) -> Result<Vec<debug::DebugVariable>, String> {
    state.debug.lock().map_err(|err| err.to_string())?.variables(frame_id)
}

#[tauri::command]
fn lsp_shutdown(state: State<AppState>) -> Result<(), String> {
    let mut servers = state.language_servers.lock().map_err(|err| err.to_string())?;
    servers.shutdown();
    Ok(())
}

#[tauri::command]
fn lsp_request(
    state: State<AppState>,
    language: String,
    method: String,
    params: serde_json::Value,
) -> Result<serde_json::Value, String> {
    if !lsp::allowed_method(&method) {
        return Err(format!("language server method is not allowed: {method}"));
    }
    let handle = {
        let servers = state.language_servers.lock().map_err(|err| err.to_string())?;
        servers.handle(&language)?
    };
    match handle {
        Some(handle) => handle.request(&method, params),
        None => Ok(serde_json::Value::Null),
    }
}

#[tauri::command]
fn open_extension_dir(app: AppHandle, id: String) -> Result<(), String> {
    let directory = extensions::ExtensionStore::new(config_subdir(&app, "extensions")?).directory(&id)?;
    let mut command = if cfg!(windows) {
        let mut command = std::process::Command::new("explorer.exe");
        command.arg(&directory);
        command
    } else if cfg!(target_os = "macos") {
        let mut command = std::process::Command::new("open");
        command.arg(&directory);
        command
    } else {
        let mut command = std::process::Command::new("xdg-open");
        command.arg(&directory);
        command
    };
    command
        .stdin(std::process::Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|err| err.to_string())
}

#[tauri::command]
fn history_record(app: AppHandle, path: String, contents: String) -> Result<(), String> {
    history::HistoryStore::new(config_subdir(&app, "history")?).record(&path, &contents)
}

#[tauri::command]
fn history_list(app: AppHandle, path: String) -> Result<Vec<HistoryEntry>, String> {
    history::HistoryStore::new(config_subdir(&app, "history")?).list(&path)
}

#[tauri::command]
fn history_read(app: AppHandle, path: String, id: String) -> Result<String, String> {
    history::HistoryStore::new(config_subdir(&app, "history")?).read(&path, &id)
}

#[tauri::command]
fn list_extensions(app: AppHandle) -> Result<Vec<InstalledExtension>, String> {
    extensions::ExtensionStore::new(config_subdir(&app, "extensions")?).list()
}

#[tauri::command]
fn read_extension_file(app: AppHandle, id: String, relative: String) -> Result<String, String> {
    extensions::ExtensionStore::new(config_subdir(&app, "extensions")?).read_file(&id, &relative)
}

#[tauri::command]
fn install_extension(app: AppHandle, source: String) -> Result<String, String> {
    extensions::ExtensionStore::new(config_subdir(&app, "extensions")?).install(Path::new(&source))
}

#[tauri::command]
fn marketplace_search(query: String, page: u32) -> Result<serde_json::Value, String> {
    marketplace::search_catalogue(&query, page)
}

#[tauri::command]
fn marketplace_details(id: String) -> Result<serde_json::Value, String> {
    marketplace::extension_details(&id)
}

#[tauri::command]
fn marketplace_install(app: AppHandle, id: String) -> Result<String, String> {
    let store = extensions::ExtensionStore::new(config_subdir(&app, "extensions")?);
    marketplace::install_from_catalogue(&store, &id)
}

#[tauri::command]
fn set_extension_denials(app: AppHandle, denials: serde_json::Value) -> Result<(), String> {
    extensions::ExtensionStore::new(config_subdir(&app, "extensions")?).set_denials(&denials)
}

#[tauri::command]
fn extension_read_workspace(app: AppHandle, state: State<AppState>, id: String, path: String) -> Result<String, String> {
    extensions::ExtensionStore::new(config_subdir(&app, "extensions")?).require_permission(&id, "workspace.read")?;
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    workspace.read_confined(Path::new(&path))
}

#[tauri::command]
fn extension_write_workspace(app: AppHandle, state: State<AppState>, id: String, path: String, contents: String) -> Result<(), String> {
    extensions::ExtensionStore::new(config_subdir(&app, "extensions")?).require_permission(&id, "workspace.write")?;
    let result = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        workspace.write_confined(Path::new(&path), &contents)
    };
    changed(&state, result)
}

#[tauri::command]
fn remove_extension(app: AppHandle, id: String) -> Result<(), String> {
    extensions::ExtensionStore::new(config_subdir(&app, "extensions")?).remove(&id)
}

#[tauri::command]
fn workspace_has_html(state: State<AppState>) -> Result<bool, String> {
    let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
    workspace.has_html()
}

#[tauri::command]
fn live_status(state: State<AppState>) -> Result<Option<u16>, String> {
    let live = state.live.lock().map_err(|err| err.to_string())?;
    Ok(live.port())
}

#[tauri::command]
fn live_start(app: AppHandle, state: State<AppState>) -> Result<u16, String> {
    let root = {
        let workspace = state.workspace.lock().map_err(|err| err.to_string())?;
        if !workspace.has_html()? {
            return Err("This folder has no HTML file.".to_string());
        }
        workspace.root_path().ok_or_else(|| "Open a folder first".to_string())?
    };
    let port = {
        let mut live = state.live.lock().map_err(|err| err.to_string())?;
        live.start(root)?
    };
    let url = format!("http://127.0.0.1:{port}/");
    let _ = app.opener().open_url(url, None::<&str>);
    Ok(port)
}

#[tauri::command]
fn live_stop(state: State<AppState>) -> Result<(), String> {
    stop_live(&state);
    Ok(())
}

fn config_subdir(app: &AppHandle, name: &str) -> Result<std::path::PathBuf, String> {
    let directory = app
        .path()
        .app_config_dir()
        .map_err(|err| err.to_string())?
        .join(name);
    std::fs::create_dir_all(&directory).map_err(|err| err.to_string())?;
    Ok(directory)
}

struct ExternalLinks;

impl<R: tauri::Runtime> tauri::plugin::Plugin<R> for ExternalLinks {
    fn name(&self) -> &'static str {
        "external-links"
    }

    fn on_navigation(&mut self, webview: &Webview<R>, url: &Url) -> bool {
        if app_document(url) {
            return true;
        }
        if matches!(url.scheme(), "http" | "https" | "mailto") {
            let _ = webview.opener().open_url(url.as_str(), None::<&str>);
        }
        false
    }
}

fn app_document(url: &Url) -> bool {
    if url.scheme() == "about" {
        return true;
    }
    if !matches!(url.path(), "/" | "" | "/index.html") {
        return false;
    }
    match url.scheme() {
        "tauri" => true,
        "http" | "https" => {
            url.host_str() == Some("tauri.localhost")
                || (cfg!(debug_assertions)
                    && matches!(url.host_str(), Some("localhost") | Some("127.0.0.1"))
                    && url.port() == Some(1420))
        }
        _ => false,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(ExternalLinks)
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState {
            workspace: Mutex::new(Workspace::new()),
            terminals: Mutex::new(terminal::TerminalManager::new()),
            language_servers: Mutex::new(lsp::LspManager::new()),
            live: Mutex::new(live::LiveServer::new()),
            debug: Mutex::new(debug::DebugManager::new()),
        })
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png")) {
                    let _ = window.set_icon(icon);
                }
                let delayed = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(12));
                    let _ = delayed.show();
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            set_workspace,
            clear_workspace,
            allow_file,
            list_dir,
            read_file,
            read_file_base64,
            write_file,
            create_file,
            create_dir,
            format_rust,
            terminal_open,
            terminal_write,
            terminal_resize,
            terminal_close,
            search_workspace,
            list_workspace_files,
            rename_path,
            duplicate_path,
            import_dropped,
            delete_path,
            history_record,
            history_list,
            history_read,
            list_extensions,
            read_extension_file,
            install_extension,
            marketplace_search,
            marketplace_details,
            marketplace_install,
            set_extension_denials,
            extension_read_workspace,
            extension_write_workspace,
            remove_extension,
            file_stamp,
            git_status,
            git_diff,
            git_add,
            git_unstage,
            git_discard,
            git_commit,
            git_blame,
            git_branches,
            git_checkout,
            git_log,
            git_push,
            git_pull,
            git_create_branch,
            git_delete_branch,
            git_publish,
            git_abort_merge,
            git_head_file,
            git_index_file,
            git_merge,
            git_take_side,
            git_fetch,
            git_stash,
            git_stash_list,
            git_stash_pop,
            replace_preview,
            replace_apply,
            parse_editorconfig,
            lsp_open,
            lsp_change,
            lsp_save,
            lsp_close,
            lsp_shutdown,
            lsp_request,
            debug_start,
            debug_stop,
            debug_continue,
            debug_step,
            debug_pause,
            debug_breakpoints,
            debug_stack,
            debug_variables,
            open_extension_dir,
            workspace_has_html,
            live_status,
            live_start,
            live_stop,
            update::update_check,
            update::update_install
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
