import { invoke } from "@tauri-apps/api/core";

export type DirEntry = {
  name: string;
  path: string;
  isDir: boolean;
};

export function liveStatus(): Promise<number | null> {
  return invoke("live_status");
}

export function liveStart(): Promise<number> {
  return invoke("live_start");
}

export function liveStop(): Promise<void> {
  return invoke("live_stop");
}

export function workspaceHasHtml(): Promise<boolean> {
  return invoke("workspace_has_html");
}

export function setWorkspace(path: string): Promise<DirEntry[]> {
  return invoke("set_workspace", { path });
}

export function clearWorkspace(): Promise<void> {
  return invoke("clear_workspace");
}

export function allowFile(path: string): Promise<string> {
  return invoke("allow_file", { path });
}

export function listDir(path: string): Promise<DirEntry[]> {
  return invoke("list_dir", { path });
}

export function readFile(path: string): Promise<string> {
  return invoke("read_file", { path });
}

export function readFileBase64(path: string): Promise<string> {
  return invoke("read_file_base64", { path });
}

export function writeFile(path: string, contents: string): Promise<void> {
  return invoke("write_file", { path, contents });
}

export function formatRust(source: string): Promise<string> {
  return invoke("format_rust", { source });
}

export function createFile(path: string): Promise<string> {
  return invoke("create_file", { path });
}

export function createDir(path: string): Promise<string> {
  return invoke("create_dir", { path });
}

export type OpenedTerminal = { id: number };

export function terminalOpen(shell: string, cwd: string | null): Promise<OpenedTerminal> {
  return invoke("terminal_open", { shell, cwd });
}

export function terminalWrite(id: number, data: string): Promise<void> {
  return invoke("terminal_write", { id, data });
}

export function terminalResize(id: number, rows: number, cols: number): Promise<void> {
  return invoke("terminal_resize", { id, rows, cols });
}

export function terminalClose(id: number): Promise<void> {
  return invoke("terminal_close", { id });
}

export type SearchMatch = {
  path: string;
  line: number;
  preview: string;
};

export type TextMatchOptions = {
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
};

export function searchWorkspace(query: string, options: TextMatchOptions): Promise<SearchMatch[]> {
  return invoke("search_workspace", { query, ...matchArgs(options) });
}

export function listWorkspaceFiles(): Promise<string[]> {
  return invoke("list_workspace_files");
}

export function renamePath(from: string, to: string): Promise<string> {
  return invoke("rename_path", { from, to });
}

export function duplicatePath(from: string, to: string): Promise<string> {
  return invoke("duplicate_path", { from, to });
}

export type ImportResult = {
  paths: string[];
  errors: string[];
};

export function importDropped(sources: string[], destination: string): Promise<ImportResult> {
  return invoke("import_dropped", { sources, destination });
}

export function deletePath(path: string): Promise<void> {
  return invoke("delete_path", { path });
}

export type FileStamp = { modifiedMs: number; size: number };

export function fileStamp(path: string): Promise<FileStamp> {
  return invoke("file_stamp", { path });
}

export type GitStatus = "modified" | "added" | "untracked" | "conflict";

export type GitChange = { path: string; status: GitStatus; staged: boolean; unstaged: boolean };

export type BlameLine = { author: string; summary: string };

export function gitStatus(): Promise<GitChange[]> {
  return invoke("git_status");
}

export function gitDiff(path: string): Promise<string> {
  return invoke("git_diff", { path });
}

export function gitAdd(path: string): Promise<void> {
  return invoke("git_add", { path });
}

export function gitUnstage(path: string): Promise<void> {
  return invoke("git_unstage", { path });
}

export function gitDiscard(path: string): Promise<void> {
  return invoke("git_discard", { path });
}

export function gitCommit(message: string): Promise<void> {
  return invoke("git_commit", { message });
}

export function gitBlame(path: string, line: number): Promise<BlameLine> {
  return invoke("git_blame", { path, line });
}

export type GitBranches = {
  current: string;
  names: string[];
  ahead: number;
  behind: number;
  upstream: boolean;
  merging: boolean;
};

export type GitLogEntry = { hash: string; summary: string; author: string };

export function gitBranches(): Promise<GitBranches> {
  return invoke("git_branches");
}

export function gitCheckout(name: string): Promise<void> {
  return invoke("git_checkout", { name });
}

export function gitLog(): Promise<GitLogEntry[]> {
  return invoke("git_log");
}

export type GitLogin = { username: string; secret: string; remember: boolean };

function gitLoginArgs(login?: GitLogin) {
  return {
    username: login?.username ?? null,
    secret: login?.secret ?? null,
    remember: login?.remember ?? null,
  };
}

export function gitPush(login?: GitLogin): Promise<string> {
  return invoke("git_push", gitLoginArgs(login));
}

export function gitPull(login?: GitLogin): Promise<string> {
  return invoke("git_pull", gitLoginArgs(login));
}

export function gitCreateBranch(name: string): Promise<void> {
  return invoke("git_create_branch", { name });
}

export function gitDeleteBranch(name: string): Promise<void> {
  return invoke("git_delete_branch", { name });
}

export function gitPublish(login?: GitLogin): Promise<string> {
  return invoke("git_publish", gitLoginArgs(login));
}

export function gitAbortMerge(): Promise<void> {
  return invoke("git_abort_merge");
}

export function gitHeadFile(path: string): Promise<string> {
  return invoke("git_head_file", { path });
}

export function gitIndexFile(path: string): Promise<string> {
  return invoke("git_index_file", { path });
}

export function gitMerge(name: string): Promise<string> {
  return invoke("git_merge", { name });
}

export function gitTakeSide(path: string, side: "ours" | "theirs"): Promise<void> {
  return invoke("git_take_side", { path, side });
}

export function gitFetch(login?: GitLogin): Promise<string> {
  return invoke("git_fetch", gitLoginArgs(login));
}

export type GitStash = { id: string; summary: string };

export function gitStash(): Promise<string> {
  return invoke("git_stash");
}

export function gitStashList(): Promise<GitStash[]> {
  return invoke("git_stash_list");
}

export function gitStashPop(name: string): Promise<string> {
  return invoke("git_stash_pop", { name });
}

export type ReplaceMatch = { path: string; line: number; preview: string };

export type ReplaceResult = { files: number; replacements: number; skipped: number };

export function replacePreview(
  query: string,
  replacement: string,
  options: TextMatchOptions,
): Promise<ReplaceMatch[]> {
  return invoke("replace_preview", { query, replacement, ...matchArgs(options) });
}

export function replaceApply(
  query: string,
  replacement: string,
  skip: string[],
  options: TextMatchOptions,
): Promise<ReplaceResult> {
  return invoke("replace_apply", { query, replacement, skip, ...matchArgs(options) });
}

function matchArgs(options: TextMatchOptions) {
  return {
    caseSensitive: options.caseSensitive,
    wholeWord: options.wholeWord,
    regex: options.regex,
  };
}

export type EditorConfig = {
  indentStyle: string | null;
  indentSize: number | null;
  tabWidth: number | null;
};

export function parseEditorConfig(source: string): Promise<EditorConfig> {
  return invoke("parse_editorconfig", { source });
}

export type LspDiagnostic = {
  line: number;
  character: number;
  endLine?: number;
  endCharacter?: number;
  message: string;
  severity: number;
};

export type LspOpenResult = { available: boolean };

export function lspOpen(path: string, language: string, text: string, version: number): Promise<LspOpenResult> {
  return invoke("lsp_open", { path, language, text, version });
}

export function lspChange(path: string, language: string, text: string, version: number): Promise<void> {
  return invoke("lsp_change", { path, language, text, version });
}

export function lspSave(path: string, language: string, text: string): Promise<void> {
  return invoke("lsp_save", { path, language, text });
}

export function lspClose(path: string, language: string): Promise<void> {
  return invoke("lsp_close", { path, language });
}

export function lspShutdown(): Promise<void> {
  return invoke("lsp_shutdown");
}

export function lspRequest(language: string, method: string, params: unknown): Promise<unknown> {
  return invoke("lsp_request", { language, method, params });
}

export type HistoryEntry = {
  id: string;
  savedAt: number;
};

export function historyRecord(path: string, contents: string): Promise<void> {
  return invoke("history_record", { path, contents });
}

export function historyList(path: string): Promise<HistoryEntry[]> {
  return invoke("history_list", { path });
}

export function historyRead(path: string, id: string): Promise<string> {
  return invoke("history_read", { path, id });
}

export function listExtensions(): Promise<{ id: string; name: string; path?: string; storagePath?: string; globalStoragePath?: string }[]> {
  return invoke("list_extensions");
}

export function readExtensionFile(id: string, relative: string): Promise<string> {
  return invoke("read_extension_file", { id, relative });
}

export function installExtension(source: string): Promise<string> {
  return invoke("install_extension", { source });
}

export type MarketplaceItem = {
  id: string;
  name: string;
  description: string;
  publisher: string;
  version: string;
  engines: string;
  categories: string[];
  permissions: string[];
  downloads: number;
  updatedAt: string;
  icon: string | null;
};

export type MarketplaceDetails = MarketplaceItem & {
  releaseNotes: string;
  sha256: string;
  screenshots: string[];
};

export type MarketplacePage = {
  page: number;
  pageSize: number;
  total: number;
  extensions: MarketplaceItem[];
};

export function marketplaceSearch(query: string, page = 1): Promise<MarketplacePage> {
  return invoke("marketplace_search", { query, page });
}

export function marketplaceDetails(id: string): Promise<MarketplaceDetails> {
  return invoke("marketplace_details", { id });
}

export function marketplaceInstall(id: string): Promise<string> {
  return invoke("marketplace_install", { id });
}

export function setExtensionDenials(denials: Record<string, string[]>): Promise<void> {
  return invoke("set_extension_denials", { denials });
}

export function readExtensionWorkspace(id: string, path: string): Promise<string> {
  return invoke("extension_read_workspace", { id, path });
}

export function writeExtensionWorkspace(id: string, path: string, contents: string): Promise<void> {
  return invoke("extension_write_workspace", { id, path, contents });
}

export function removeInstalledExtension(id: string): Promise<void> {
  return invoke("remove_extension", { id });
}

export function openExtensionDir(id: string): Promise<void> {
  return invoke("open_extension_dir", { id });
}

export type UpdateOffer = {
  current: string;
  latest: string;
  notes: string;
  manual: boolean;
  kind: "nsis" | "deb" | "rpm" | "appimage" | "manual";
};

export type UpdateProgress = {
  stage: "download" | "install" | "permission" | "restart" | string;
  received: number;
  total: number;
  message: string;
};

export function updateCheck(): Promise<UpdateOffer | null> {
  return invoke("update_check");
}

export function updateInstall(): Promise<void> {
  return invoke("update_install");
}

export type DebugPoint = { path: string; lines: number[] };
export type DebugFrame = { id: number; name: string; path: string; line: number };
export type DebugVariable = { name: string; value: string; typeName: string };

export function debugStart(path: string, language: string, breakpoints: DebugPoint[]): Promise<void> {
  return invoke("debug_start", { path, language, breakpoints });
}

export function debugStop(): Promise<void> {
  return invoke("debug_stop");
}

export function debugContinue(): Promise<void> {
  return invoke("debug_continue");
}

export function debugStep(kind: "over" | "in" | "out"): Promise<void> {
  return invoke("debug_step", { kind });
}

export function debugPause(): Promise<void> {
  return invoke("debug_pause");
}

export function debugBreakpoints(breakpoints: DebugPoint[]): Promise<void> {
  return invoke("debug_breakpoints", { breakpoints });
}

export function debugStack(): Promise<DebugFrame[]> {
  return invoke("debug_stack");
}

export function debugVariables(frameId: number): Promise<DebugVariable[]> {
  return invoke("debug_variables", { frameId });
}

export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = error.message;
    if (typeof message === "string") return message;
  }
  return String(error);
}
