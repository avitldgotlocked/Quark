<script lang="ts">
  import type { EngineView } from "$lib/engine/view";
  import { onMount } from "svelte";
  import { listen } from "@tauri-apps/api/event";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { open } from "@tauri-apps/plugin-dialog";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import File from "@lucide/svelte/icons/file";
  import FileCode from "@lucide/svelte/icons/file-code";
  import FilePlus from "@lucide/svelte/icons/file-plus";
  import Files from "@lucide/svelte/icons/files";
  import FolderOpen from "@lucide/svelte/icons/folder-open";
  import FolderPlus from "@lucide/svelte/icons/folder-plus";
  import GitBranch from "@lucide/svelte/icons/git-branch";
  import Image from "@lucide/svelte/icons/image";
  import ListTree from "@lucide/svelte/icons/list-tree";
  import Lock from "@lucide/svelte/icons/lock";
  import Pilcrow from "@lucide/svelte/icons/pilcrow";
  import Radio from "@lucide/svelte/icons/radio";
  import TextCursor from "@lucide/svelte/icons/text-cursor";
  import Type from "@lucide/svelte/icons/type";
  import X from "@lucide/svelte/icons/x";
  import ClipboardCopy from "@lucide/svelte/icons/clipboard-copy";
  import CopyPlus from "@lucide/svelte/icons/copy-plus";
  import Command from "@lucide/svelte/icons/command";
  import FileSearch from "@lucide/svelte/icons/file-search";
  import PencilLine from "@lucide/svelte/icons/pencil-line";
  import ScrollText from "@lucide/svelte/icons/scroll-text";
  import SettingsIcon from "@lucide/svelte/icons/settings";
  import SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import CircleX from "@lucide/svelte/icons/circle-x";
  import QuarkMark from "$lib/components/QuarkMark.svelte";
  import {
    clearWorkspace,
    allowFile,
    createDir,
    createFile,
    debugBreakpoints,
    debugContinue,
    debugPause,
    debugStack,
    debugStart,
    debugStep,
    debugStop,
    debugVariables,
    deletePath,
    duplicatePath,
    errorMessage,
    fileStamp,
    formatRust,
    gitAdd,
    gitBlame,
    gitBranches,
    gitAbortMerge,
    gitCheckout,
    gitCommit,
    gitCreateBranch,
    gitDeleteBranch,
    gitDiscard,
    gitFetch,
    gitHeadFile,
    gitIndexFile,
    gitLog,
    gitMerge,
    gitPublish,
    gitPull,
    gitPush,
    gitStash,
    gitStashList,
    gitStashPop,
    gitStatus,
    gitTakeSide,
    gitUnstage,
    historyList,
    historyRead,
    historyRecord,
    importDropped,
    installExtension,
    marketplaceInstall,
    readExtensionWorkspace,
    setExtensionDenials,
    writeExtensionWorkspace,
    listDir,
    listExtensions,
    listWorkspaceFiles,
    liveStart,
    liveStatus,
    liveStop,
    lspChange,
    lspClose,
    lspOpen,
    lspRequest,
    lspSave,
    openExtensionDir,
    parseEditorConfig,
    readExtensionFile,
    readFile,
    readFileBase64,
    removeInstalledExtension,
    renamePath,
    replaceApply,
    replacePreview,
    searchWorkspace,
    setWorkspace,
    updateCheck,
    updateInstall,
    workspaceHasHtml,
    writeFile,
    type DebugFrame,
    type DebugPoint,
    type DebugVariable,
    type DirEntry,
    type EditorConfig,
    type GitChange,
    type GitLogin,
    type GitLogEntry,
    type GitStash,
    type GitStatus,
    type TextMatchOptions,
    type UpdateOffer,
    type UpdateProgress,
    type HistoryEntry,
    type LspDiagnostic,
    type SearchMatch,
  } from "$lib/api";
  import Bug from "@lucide/svelte/icons/bug";
  import CommandPalette from "$lib/components/CommandPalette.svelte";
  import DebugOutput from "$lib/components/DebugOutput.svelte";
  import DebugPanel from "$lib/components/DebugPanel.svelte";
  import CredentialDialog from "$lib/components/CredentialDialog.svelte";
  import DiffView from "$lib/components/DiffView.svelte";
  import KeybindingsDialog from "$lib/components/KeybindingsDialog.svelte";
  import Outline from "$lib/components/Outline.svelte";
  import SourceControl from "$lib/components/SourceControl.svelte";
  import EditorPane from "$lib/components/EditorPane.svelte";
  import ExtensionsDialog from "$lib/components/ExtensionsDialog.svelte";
  import MarketplacePanel from "$lib/components/MarketplacePanel.svelte";
  import Puzzle from "@lucide/svelte/icons/puzzle";
  import FileTree from "$lib/components/FileTree.svelte";
  import FindDialog from "$lib/components/FindDialog.svelte";
  import HistoryDialog from "$lib/components/HistoryDialog.svelte";
  import MenuBar from "$lib/components/MenuBar.svelte";
  import NameDialog from "$lib/components/NameDialog.svelte";
  import ProblemsDialog from "$lib/components/ProblemsDialog.svelte";
  import PromptDialog from "$lib/components/PromptDialog.svelte";
  import ReloadDialog from "$lib/components/ReloadDialog.svelte";
  import SettingsDialog from "$lib/components/SettingsDialog.svelte";
  import TabBar from "$lib/components/TabBar.svelte";
  import TerminalPanel from "$lib/components/TerminalPanel.svelte";
  import UpdateBubble from "$lib/components/UpdateBubble.svelte";
  import UpdateDialog from "$lib/components/UpdateDialog.svelte";
  import { performEditorAction, type EditorAction } from "$lib/editor/commands";
  import { builtinExtension } from "$lib/editor/builtin";
  import { detectLanguage } from "$lib/editor/detect";
  import {
    commandById,
    formatterFor,
    languageById,
    languageForPath,
    listCommands,
    listThemes,
    registerExtension,
    unregisterExtension,
  } from "$lib/editor/registry";
  import {
    activateForCommand,
    activateForLanguage,
    activateInstalledExtensions,
    advertisedCommands,
    applyOpenFileHooks,
    loadDenials,
    loadDisabledExtensions,
    setPermissionDenied,
    setExtensionEnabled,
    type LoadedExtension,
  } from "$lib/extensions";
  import { commandForChord, editorCommands, eventChord, resolveBindings } from "$lib/keybindings";
  import { applyTextEdits, workspaceChanges } from "$lib/lsp/edits";
  import { breadcrumbAt, codeLocations, flattenSymbols, indentTrail, lineEnding, outlineFromSource, retargetPath, type SymbolItem } from "$lib/lsp/symbols";
  import { pathToUri, uriToPath } from "$lib/lsp/uri";
  import { codeActionProvidersFor, renameProvidersFor, symbolProvidersFor, wordAround, wordOccurrences } from "$lib/engine/providers";
  import { indentOverride } from "$lib/indent";
  import { base64ToBlob, imageMediaType } from "$lib/images";
  import { ensureLspEvents, onLspDiagnostics } from "$lib/lspEvents";
  import { isTreeDrag, treeDragPath } from "$lib/drag";
  import { renderMarkdown } from "$lib/markdown";
  import { directoryName, fileName, isInside, joinPath, pathsEqual, resolveDocumentLink } from "$lib/paths";
  import { packageScripts, scriptCommand } from "$lib/scripts";
  import {
    loadSession,
    remember,
    RECENT_FILE_LIMIT,
    RECENT_FOLDER_LIMIT,
    saveSession,
  } from "$lib/session";
  import {
    clampSidebarWidth,
    clampTerminalHeight,
    hostPlatform,
    loadSettings,
    saveSettings,
    type Settings,
  } from "$lib/settings";
  import { applyTheme, builtinThemes, oneDarkTheme, resolveTheme, type ThemeColors } from "$lib/theme";

  type Tab = {
    path: string;
    name: string;
    content: string;
    savedContent: string;
    languageId: string;
    languageName: string;
    cursor: number;
    scrollTop: number;
    revision: number;
    imageUrl: string | null;
    readOnly: boolean;
  };

  type SaveChoice = "save" | "discard" | "cancel";
  type PaletteItem = { id: string; title: string; recent?: boolean; run: () => void | Promise<void> };
  type DiffSides = { name: string; before: string; after: string; beforeLabel: string; afterLabel: string };

  const READ_ONLY_BYTES = 1_000_000;
  const recentCommandIds: string[] = [];

  let settings = $state(loadSettings());
  let rootPath = $state<string | null>(null);
  let treeCollapsed = $state(false);
  let rootEntries = $state<DirEntry[]>([]);
  let tabs = $state<Tab[]>([]);
  let activePath = $state<string | null>(null);
  let selectedPath = $state<string | null>(null);
  let selectedIsDir = $state(false);
  let selectedPaths = $state<{ path: string; isDir: boolean }[]>([]);
  let treeRevision = $state(0);
  let cursor = $state<"start" | "preserve" | "restore" | "line">("start");
  let cursorLine = $state(1);
  let status = $state("");
  let statusIsError = $state(false);
  let statusToken = 0;
  let livePort = $state<number | null>(null);
  let hasHtml = $state(false);
  let markdownPreview = $state(false);
  let packageScriptNames = $state<string[]>([]);
  let draggingPath = $state<string | null>(null);
  let treeMenuEl = $state<HTMLDivElement | null>(null);
  let settingsOpen = $state(false);
  let extensionsOpen = $state(false);
  let findOpen = $state(false);
  let paletteOpen = $state(false);
  let pickerTitle = $state("Command Palette");
  let pickerPlaceholder = $state("Type a command");
  let pickerQuery = $state<((query: string) => void) | null>(null);
  let historyOpen = $state(false);
  let nameRequest = $state<null | { kind: "file" | "dir" | "rename" | "duplicate" | "symbol" | "branch" | "local"; path?: string; ranges?: { from: number; to: number }[] }>(null);
  let creatingEntry = $derived(
    nameRequest && (nameRequest.kind === "file" || nameRequest.kind === "dir") && (nameRequest.path ?? rootPath)
      ? { parent: (nameRequest.path ?? rootPath) as string, kind: nameRequest.kind }
      : null,
  );
  let nameError = $state("");
  let recentFiles = $state<string[]>([]);
  let recentFolders = $state<string[]>([]);
  let installed = $state<LoadedExtension[]>([]);
  let selectedExtension = $state<string | null>(null);
  let extensionMessage = $state("");
  let historyEntries = $state<HistoryEntry[]>([]);
  let paletteItems = $state<PaletteItem[]>([]);
  let themeRevision = $state(0);
  let activeTheme = $state<ThemeColors>(oneDarkTheme);
  let acceptSessionWrites = $state(false);
  let sessionReady = $state(false);
  let gitFiles = $state<Record<string, GitStatus>>({});
  let gitChanges = $state<GitChange[]>([]);
  let sidebarMode = $state<"files" | "changes" | "outline" | "debug" | "extensions">("files");
  let bottomMode = $state<"terminal" | "output">("terminal");

  type SideMode = "files" | "changes" | "outline" | "debug" | "extensions";
  const sideModes: { id: SideMode; label: string; icon: typeof Files }[] = [
    { id: "files", label: "Explorer", icon: Files },
    { id: "changes", label: "Source control", icon: GitBranch },
    { id: "outline", label: "Outline", icon: ListTree },
    { id: "debug", label: "Run and debug", icon: Bug },
    { id: "extensions", label: "Extensions", icon: Puzzle },
  ];

  function chooseSideMode(mode: SideMode) {
    if (settings.showExplorer && sidebarMode === mode) {
      updateSettings({ ...settings, showExplorer: false });
      return;
    }
    sidebarMode = mode;
    if (!settings.showExplorer) updateSettings({ ...settings, showExplorer: true });
  }
  let debugPoints = $state<DebugPoint[]>([]);
  let debugStatus = $state<"idle" | "running" | "paused">("idle");
  let debugFrames = $state<DebugFrame[]>([]);
  let debugLocals = $state<DebugVariable[]>([]);
  let debugFrameId = $state<number | null>(null);
  let debugOutput = $state("");
  let stoppedAt = $state<{ path: string; line: number } | null>(null);
  let dropTarget = $state<string | null>(null);
  let secondaryPath = $state<string | null>(null);
  let focusedPane = $state<"primary" | "secondary">("primary");
  let blameText = $state("");
  let outlineSymbols = $state<SymbolItem[]>([]);
  let treeMenu = $state<null | { path: string; isDir: boolean; x: number; y: number }>(null);
  let keysOpen = $state(false);
  const updateDismissKey = "quark.update.dismissed";
  let updateOffer = $state<UpdateOffer | null>(null);
  let updateBubble = $state(false);
  let updateDialog = $state(false);
  let updateManual = $state(false);
  let updateProgress = $state<UpdateProgress | null>(null);
  let updateError = $state("");
  let updateBusy = $state(false);
  let extensionBindings = $state<{ command: string; key: string }[]>([]);
  let fileList: string[] | null = null;
  let workspaceSymbolTimer: ReturnType<typeof setTimeout> | undefined;
  let blameTimer: ReturnType<typeof setTimeout> | undefined;
  const views = new Map<string, EngineView>();
  let editorConfig = $state<EditorConfig | null>(null);
  let diagnostics = $state<Record<string, { path: string; items: LspDiagnostic[] }>>({});
  let missingServers = $state<Record<string, boolean>>({});
  let problemsOpen = $state(false);
  let diffView = $state<DiffSides | null>(null);
  let caretLine = $state(1);
  let caretColumn = $state(1);
  let firstVisibleLine = $state(1);
  let gitReady = $state(false);
  let gitBranch = $state("");
  let gitBranchNames = $state<string[]>([]);
  let gitAhead = $state(0);
  let gitBehind = $state(0);
  let gitUpstream = $state(false);
  let gitMerging = $state(false);
  let gitLogEntries = $state<GitLogEntry[]>([]);
  let gitStashes = $state<GitStash[]>([]);
  let gitOutput = $state("");
  let gitNotice = $state("");
  let gitRejected = $state(false);
  let gitLogin = $state<null | { error: string; username: string; remember: boolean; resolve: (login: GitLogin | null) => void }>(null);
  const noUpstreamNotice = "This branch has no upstream.";
  const autoSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const changeTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const savingPaths = new Set<string>();
  let polling = false;
  let reloadRequest = $state<null | { path: string; name: string; resolve: (choice: "reload" | "keep") => void }>(null);
  const stamps = new Map<string, number>();
  const documentVersions = new Map<string, number>();
  let prompt = $state<null | { message: string; resolve: (choice: SaveChoice) => void }>(null);
  let terminalApi = $state<{ open: () => void; closeActive: () => void; run: (line: string) => Promise<void> } | null>(null);
  let focusedPath = $derived(focusedPane === "secondary" && secondaryPath ? secondaryPath : activePath);
  let active = $derived(tabs.find((tab) => tab.path === focusedPath) ?? null);
  let primaryTab = $derived(tabs.find((tab) => tab.path === activePath) ?? null);
  let secondaryTab = $derived(tabs.find((tab) => tab.path === secondaryPath) ?? null);
  const previewTab = $derived(focusedPane === "secondary" && secondaryTab ? secondaryTab : primaryTab);
  const markdownHtml = $derived(
    markdownPreview && previewTab?.languageId === "markdown" ? renderMarkdown(previewTab.content) : "",
  );
  const editorCrumbs = $derived.by(() => {
    if (!active || active.imageUrl) return [];
    const symbols = breadcrumbAt(outlineSymbols, caretLine);
    if (symbols.length > 0) return symbols;
    return indentTrail(active.content, caretLine);
  });
  const stickyLines = $derived.by(() => {
    if (!active || active.imageUrl) return [];
    const lines = active.content.split(/\r?\n/);
    const seen = new Set<number>();
    const above = editorCrumbs.filter((crumb) => {
      if (crumb.line >= firstVisibleLine || seen.has(crumb.line)) return false;
      seen.add(crumb.line);
      return true;
    });
    return above.slice(-3).map((crumb) => ({ line: crumb.line, text: lines[crumb.line - 1] ?? "" }));
  });
  let resolvedBindings = $derived(resolveBindings(settings.keybindings, extensionBindings));
  let commands = $state(listCommands());
  let recentFileItems = $derived(recentFiles.map((path) => ({ path, label: fileName(path) })));
  let recentFolderItems = $derived(recentFolders.map((path) => ({ path, label: fileName(path) })));
  let effectiveIndent = $derived(indentOverride(settings, editorConfig));
  const noDiagnostics: LspDiagnostic[] = [];
  function shownDiagnostics(path: string): LspDiagnostic[] {
    const tab = tabs.find((item) => pathKey(item.path) === pathKey(path));
    if (tab && !lspLanguage(tab.languageId)) return noDiagnostics;
    return diagnostics[pathKey(path)]?.items ?? noDiagnostics;
  }
  let activeDiagnostics = $derived(focusedPath ? shownDiagnostics(focusedPath) : noDiagnostics);
  function fileDiagnostics(path: string): LspDiagnostic[] {
    return shownDiagnostics(path);
  }
  let problemItems = $derived(
    focusedPath ? activeDiagnostics.map((diagnostic) => ({ path: focusedPath, diagnostic })) : [],
  );
  let themeChoices = $derived.by(() => {
    themeRevision;
    const extra = listThemes().filter((theme) => !builtinThemes.some((item) => item.id === theme.id));
    const choices: { id: string; name: string; preview?: { chrome: string; editor: string; accent: string; text: string } }[] = [
      ...builtinThemes,
      ...extra,
    ].map((theme) => ({
      id: theme.id,
      name: theme.name,
      preview: { chrome: theme.panel, editor: theme.editorBackground, accent: theme.accent, text: theme.editorForeground },
    }));
    if (!choices.some((theme) => theme.id === settings.theme)) {
      choices.unshift({ id: settings.theme, name: settings.theme });
    }
    return choices;
  });

  unregisterExtension("builtin");
  unregisterExtension("editor.core");
  registerExtension(builtinExtension((source) => formatRust(source)));
  registerExtension({
    id: "editor.core",
    commands: [
      { id: "editor.save", title: "Save", run: () => saveActive() },
      { id: "editor.format", title: "Format Document", run: () => formatActive() },
    ],
  });
  commands = listCommands();

  $effect(() => {
    themeRevision;
    const theme = resolveTheme(settings.theme, listThemes());
    applyTheme(theme);
    activeTheme = theme;
  });

  $effect(() => {
    if (!acceptSessionWrites) return;
    saveSession({
      workspace: rootPath,
      activePath,
      recentFiles,
      recentFolders,
      tabs: tabs.map((tab) => ({
        path: tab.path,
        cursor: tab.cursor,
        scrollTop: tab.scrollTop,
        dirtyContent: tab.content === tab.savedContent ? null : tab.content,
      })),
    });
  });

  function pathKey(path: string) {
    return path.replace(/\\/g, "/").toLowerCase();
  }

  function serverFamily(languageId: string): "rust" | "typescript" | "python" | "go" | "clangd" | null {
    const language = lspLanguage(languageId);
    if (!language) return null;
    if (language === "rust") return "rust";
    if (language === "python") return "python";
    if (language === "go") return "go";
    if (language === "c" || language === "cpp" || language === "objectivec" || language === "objectivecpp") return "clangd";
    return "typescript";
  }

  function lspLanguage(languageId: string): string | null {
    switch (languageId) {
      case "rust":
        return "rust";
      case "javascript":
        return "javascript";
      case "jsx":
        return "javascriptreact";
      case "typescript":
        return "typescript";
      case "tsx":
        return "typescriptreact";
      case "python":
        return "python";
      case "go":
        return "go";
      case "c":
        return "c";
      case "cpp":
        return "cpp";
      case "objectivec":
        return "objectivec";
      case "objectivecpp":
        return "objectivecpp";
      default:
        return null;
    }
  }

  function rememberCommand(id: string) {
    const existing = recentCommandIds.indexOf(id);
    if (existing !== -1) recentCommandIds.splice(existing, 1);
    recentCommandIds.unshift(id);
    recentCommandIds.splice(8);
  }

  async function fileIsReadOnly(path: string): Promise<boolean> {
    try {
      return (await fileStamp(path)).size >= READ_ONLY_BYTES;
    } catch {
      return false;
    }
  }

  function detectedLanguage(content: string): { id: string; name: string } | null {
    const id = detectLanguage(content);
    if (!id) return null;
    const known = languageById(id);
    return { id, name: known?.name ?? id };
  }

  function assignLanguage(tab: Tab, nextId: string, nextName: string) {
    if (tab.languageId === nextId && tab.languageName === nextName) return;
    const previous = tab.languageId;
    if (previous !== nextId && lspLanguage(previous) && documentVersions.has(tab.path)) {
      void syncDocument({ path: tab.path, languageId: previous, content: tab.content }, "close");
    }
    tab.languageId = nextId;
    tab.languageName = nextName;
    if (previous === nextId) return;
    const key = pathKey(tab.path);
    if (diagnostics[key]) {
      const next = { ...diagnostics };
      delete next[key];
      diagnostics = next;
    }
    noticeLanguage(nextId);
  }

  function alignTab(tab: Tab) {
    if (tab.imageUrl) return;
    const fromPath = languageForPath(tab.path);
    if (!fromPath || tab.languageId === fromPath.id) return;
    assignLanguage(tab, fromPath.id, fromPath.name);
    if (lspLanguage(tab.languageId)) void syncDocument(tab, "open");
  }

  function textAfterOpen(path: string, languageId: string | null, content: string) {
    let next = content;
    applyOpenFileHooks({
      path,
      languageId,
      getContent: () => next,
      setContent: (value) => {
        next = value;
      },
    });
    return next;
  }

  function report(message: string, isError: boolean) {
    status = message;
    statusIsError = isError;
    const token = ++statusToken;
    if (!message) return;
    window.setTimeout(() => {
      if (token !== statusToken) return;
      status = "";
      statusIsError = false;
    }, isError ? 6000 : 4000);
  }

  async function refreshProjectKind() {
    if (!rootPath) {
      hasHtml = false;
      return;
    }
    try {
      hasHtml = await workspaceHasHtml();
    } catch {
      hasHtml = false;
    }
  }

  async function toggleLive() {
    try {
      if (livePort) {
        await liveStop();
        livePort = null;
        report("Live server stopped", false);
        return;
      }
      const port = await liveStart();
      livePort = port;
      report(`Live at http://127.0.0.1:${port}/`, false);
    } catch (error) {
      livePort = await liveStatus().catch(() => null);
      report(errorMessage(error), true);
    }
  }

  function updateSettings(next: Settings) {
    settings = saveSettings(next);
  }

  function askSave(message: string): Promise<SaveChoice> {
    return new Promise((resolve) => {
      prompt = { message, resolve };
    });
  }

  function chooseSave(choice: SaveChoice) {
    const current = prompt;
    prompt = null;
    current?.resolve(choice);
  }

  async function settleDirty(message: string): Promise<boolean> {
    const dirty = tabs.filter((tab) => tab.content !== tab.savedContent);
    if (dirty.length === 0) return true;
    const choice = await askSave(message);
    if (choice === "cancel") return false;
    if (choice === "save") {
      try {
        for (const tab of dirty) await saveTab(tab);
      } catch (error) {
        report(errorMessage(error), true);
        return false;
      }
    }
    return true;
  }

  function setExplorerSelection(items: { path: string; isDir: boolean }[]) {
    selectedPaths = items;
    const anchor = items.at(-1);
    selectedPath = anchor?.path ?? null;
    selectedIsDir = anchor?.isDir ?? false;
  }

  function selectExplorerItem(path: string, isDir: boolean) {
    setExplorerSelection([{ path, isDir }]);
  }

  function toggleExplorerItem(path: string, isDir: boolean) {
    const exists = selectedPaths.some((item) => pathsEqual(item.path, path));
    const next = exists
      ? selectedPaths.filter((item) => !pathsEqual(item.path, path))
      : [...selectedPaths, { path, isDir }];
    if (!exists || pathsEqual(selectedPath, path)) setExplorerSelection(next);
    else selectedPaths = next;
  }

  function selectionRoots(items: { path: string; isDir: boolean }[]) {
    return items.filter(
      (item) => !items.some((other) => other.isDir && !pathsEqual(other.path, item.path) && isInside(other.path, item.path)),
    );
  }

  function parentForCreate(): string | null {
    if (!rootPath) return null;
    if (!selectedPath) return rootPath;
    if (selectedIsDir) return selectedPath;
    const parent = directoryName(selectedPath);
    return parent || rootPath;
  }

  async function refreshTree(parent: string) {
    if (rootPath && parent === rootPath) {
      rootEntries = await listDir(parent);
    }
    treeRevision += 1;
  }

  async function loadPackageScripts() {
    if (!rootPath) {
      packageScriptNames = [];
      return;
    }
    try {
      packageScriptNames = packageScripts(await readFile(joinPath(rootPath, "package.json")));
    } catch {
      packageScriptNames = [];
    }
  }

  async function openWorkspace(path: string) {
    const ok = await settleDirty("Save changes before opening another folder?");
    if (!ok) return;
    try {
      rootEntries = await setWorkspace(path);
      rootPath = path;
      treeCollapsed = false;
      setExplorerSelection([]);
      for (const tab of tabs) releaseImage(tab);
      tabs = [];
      activePath = null;
      secondaryPath = null;
      focusedPane = "primary";
      invalidateFiles();
      diagnostics = {};
      missingServers = {};
      stamps.clear();
      documentVersions.clear();
      diffView = null;
      recentFolders = remember(recentFolders, path, RECENT_FOLDER_LIMIT);
      await loadEditorConfig(path);
      await refreshGit();
      await loadPackageScripts();
      livePort = null;
      await refreshProjectKind();
      report("", false);
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function closeFolder() {
    if (!rootPath) return;
    const keepWorkspace = tabs.length > 0;
    rootPath = null;
    rootEntries = [];
    setExplorerSelection([]);
    treeCollapsed = false;
    dropTarget = null;
    packageScriptNames = [];
    editorConfig = null;
    fileList = null;
    gitChanges = [];
    gitFiles = {};
    gitReady = false;
    gitBranch = "";
    gitBranchNames = [];
    gitAhead = 0;
    gitBehind = 0;
    gitUpstream = false;
    gitMerging = false;
    gitLogEntries = [];
    gitStashes = [];
    gitOutput = "";
    gitNotice = "";
    gitRejected = false;
    livePort = null;
    hasHtml = false;
    void liveStop().catch(() => undefined);
    if (keepWorkspace) return;
    try {
      await clearWorkspace();
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function openFolder() {
    const selected = await open({ directory: true, multiple: false, title: "Open folder" });
    if (typeof selected !== "string") return;
    await openWorkspace(selected);
  }

  async function openSingleFile() {
    const selected = await open({ directory: false, multiple: false, title: "Open file" });
    if (typeof selected !== "string") return;
    await openRecentFile(selected);
  }

  async function openRecentFile(path: string) {
    if (!(rootPath && isInside(rootPath, path))) {
      try {
        await allowFile(path);
      } catch (error) {
        report(errorMessage(error), true);
        return;
      }
    }
    await openFile(path);
  }

  $effect(() => {
    const file = previewTab?.path ?? null;
    const root = rootPath;
    const openLinkedFile = (event: Event) => {
      const raw = (event as CustomEvent<string>).detail;
      if (!file || !raw) return;
      const path = resolveDocumentLink(file, raw, root);
      if (path) void openRecentFile(path);
    };
    window.addEventListener("quark-open-link", openLinkedFile);
    return () => window.removeEventListener("quark-open-link", openLinkedFile);
  });

  function askRename(path: string) {
    nameError = "";
    sidebarMode = "files";
    treeCollapsed = false;
    nameRequest = { kind: "rename", path };
  }

  function askCreate(kind: "file" | "dir") {
    if (!rootPath) {
      report("Open a folder first", true);
      return;
    }
    nameError = "";
    sidebarMode = "files";
    treeCollapsed = false;
    nameRequest = { kind, path: parentForCreate() ?? rootPath };
  }

  async function submitName(name: string) {
    const request = nameRequest;
    const parent =
      request && (request.kind === "file" || request.kind === "dir") ? request.path ?? parentForCreate() : parentForCreate();
    if (!parent || !request) return;
    nameError = "";
    const path = joinPath(parent, name);
    try {
      if (request.kind === "file") {
        await createFile(path);
        await refreshTree(parent);
        nameRequest = null;
        invalidateFiles();
        await openFile(path);
        void refreshProjectKind();
      } else {
        await createDir(path);
        await refreshTree(parent);
        invalidateFiles();
        selectedPath = path;
        selectedIsDir = true;
        selectedPaths = [{ path, isDir: true }];
        nameRequest = null;
        void refreshProjectKind();
        report("Folder created", false);
      }
    } catch (error) {
      nameError = errorMessage(error);
    }
  }

  function releaseImage(tab: Tab) {
    if (tab.imageUrl) URL.revokeObjectURL(tab.imageUrl);
  }

  async function loadImageUrl(path: string): Promise<string> {
    const type = imageMediaType(path);
    if (!type) throw new Error("Not an image");
    const encoded = await readFileBase64(path);
    return URL.createObjectURL(base64ToBlob(encoded, type));
  }

  function imageTab(path: string, url: string, cursor = 0, scrollTop = 0): Tab {
    return {
      path,
      name: fileName(path),
      content: "",
      savedContent: "",
      languageId: "image",
      languageName: "Image",
      cursor,
      scrollTop,
      revision: 1,
      imageUrl: url,
      readOnly: false,
    };
  }

  function openTreeMenu(path: string, isDir: boolean, x: number, y: number) {
    if (!selectedPaths.some((item) => pathsEqual(item.path, path))) selectExplorerItem(path, isDir);
    else {
      selectedPath = path;
      selectedIsDir = isDir;
    }
    const menuWidth = 168;
    const menuHeight = 148;
    const left = Math.min(Math.max(8, x), Math.max(8, window.innerWidth - menuWidth - 8));
    const top = Math.min(Math.max(8, y), Math.max(8, window.innerHeight - menuHeight - 8));
    treeMenu = { path, isDir, x: left, y: top };
  }

  async function openFile(path: string) {
    selectExplorerItem(path, false);
    recentFiles = remember(recentFiles, path, RECENT_FILE_LIMIT);
    if (imageMediaType(path)) {
      const existing = tabs.find((tab) => tab.path === path);
      if (existing) {
        selectTab(path);
        report("", false);
        return;
      }
      try {
        const url = await loadImageUrl(path);
        tabs = [...tabs, imageTab(path, url)];
        assignFocused(path);
        report("", false);
      } catch (error) {
        report(errorMessage(error), true);
      }
      return;
    }
    const existing = tabs.find((tab) => tab.path === path);
    if (existing) {
      alignTab(existing);
      selectTab(path);
      return;
    }
    try {
      const readOnly = await fileIsReadOnly(path);
      const disk = await readFile(path);
      const fromPath = languageForPath(path);
      const content = textAfterOpen(path, fromPath?.id ?? null, disk);
      const language = fromPath ?? detectedLanguage(content);
      tabs = [
        ...tabs,
        {
          path,
          name: fileName(path),
          content,
          savedContent: disk,
          languageId: language?.id ?? "plaintext",
          languageName: language?.name ?? "Plain Text",
          cursor: 0,
          scrollTop: 0,
          revision: 1,
          imageUrl: null,
          readOnly,
        },
      ];
      assignFocused(path);
      noticeLanguage(language?.id ?? "plaintext");
      bump(path, "start");
      void rememberStamp(path);
      void syncDocument(tabs.find((tab) => tab.path === path)!, "open");
      report("", false);
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  function selectTab(path: string) {
    assignFocused(path);
    const tab = tabs.find((item) => item.path === path);
    if (tab?.imageUrl) return;
    bump(path, "restore");
  }

  async function closeTab(path: string) {
    const tab = tabs.find((item) => item.path === path);
    if (!tab) return;
    if (tab.content !== tab.savedContent) {
      const choice = await askSave(`${tab.name} has unsaved changes.`);
      if (choice === "cancel") return;
      if (choice === "save") {
        try {
          await saveTab(tab);
        } catch (error) {
          report(errorMessage(error), true);
          return;
        }
      }
    }
    clearTimeout(autoSaveTimers.get(path));
    autoSaveTimers.delete(path);
    clearTimeout(changeTimers.get(path));
    changeTimers.delete(path);
    releaseImage(tab);
    const index = tabs.findIndex((item) => item.path === path);
    const remaining = tabs.filter((item) => item.path !== path);
    const closing = tabs.find((item) => item.path === path);
    if (closing) void syncDocument(closing, "close");
    tabs = remaining;
    views.delete(path);
    if (remaining.length === 0 && !rootPath) void clearWorkspace().catch((error) => report(errorMessage(error), true));
    if (secondaryPath === path) {
      secondaryPath = null;
      if (focusedPane === "secondary") focusedPane = "primary";
    }
    if (activePath !== path) return;
    const next = remaining[index] ?? remaining[index - 1];
    activePath = next?.path ?? null;
    if (next) bump(next.path, "restore");
  }

  function onEditorChange(path: string, next: string) {
    const index = tabs.findIndex((tab) => tab.path === path);
    if (index === -1 || tabs[index].content === next) return;
    const current = tabs[index];
    current.content = next;
    const fromPath = languageForPath(current.path);
    if (fromPath) {
      if (current.languageId !== fromPath.id) assignLanguage(current, fromPath.id, fromPath.name);
    } else {
      const detected = detectedLanguage(next);
      const nextId = detected?.id ?? "plaintext";
      if (current.languageId !== nextId) assignLanguage(current, nextId, detected?.name ?? "Plain Text");
    }
    if (settings.autoSave && !current.readOnly && !current.imageUrl) {
      clearTimeout(autoSaveTimers.get(path));
      autoSaveTimers.set(
        path,
        setTimeout(() => {
          autoSaveTimers.delete(path);
          if (!tabs.includes(current)) return;
          void saveTab(current)
            .then(() => report("Saved", false))
            .catch((error) => report(errorMessage(error), true));
        }, 1000),
      );
    }
    const language = lspLanguage(current.languageId);
    if (!language) return;
    clearTimeout(changeTimers.get(path));
    changeTimers.set(
      path,
      setTimeout(() => {
        changeTimers.delete(path);
        if (!tabs.includes(current)) return;
        void syncDocument(current, documentVersions.has(current.path) ? "change" : "open");
      }, 300),
    );
  }

  function onEditorCursor(path: string, head: number, scrollTop: number, line: number, column: number, firstVisible: number) {
    const tab = tabs.find((item) => item.path === path);
    if (!tab) return;
    if (tab.cursor !== head || tab.scrollTop !== scrollTop) {
      tab.cursor = head;
      tab.scrollTop = scrollTop;
    }
    if (path !== focusedPath) return;
    caretLine = line;
    caretColumn = column;
    firstVisibleLine = firstVisible;
    clearTimeout(blameTimer);
    blameTimer = setTimeout(() => void loadBlame(path, line), 200);
  }

  function formatTypedLine(languageId: string, line: string, previous: string) {
    if (!settings.formatOnType) return null;
    const formatter = formatterFor(languageId);
    if (!formatter?.formatLine) return null;
    return formatter.formatLine(line, previous);
  }

  async function saveTab(tab: Tab) {
    if (tab.imageUrl) return;
    if (tab.readOnly) {
      report("This file is read-only", true);
      return;
    }
    if (settings.formatOnSave) {
      const formatter = formatterFor(tab.languageId);
      if (formatter) {
        try {
          const before = tab.content;
          const formatted = await formatter.format(before);
          if (formatted !== before && tab.content === before) {
            tab.content = formatted;
            bump(tab.path, "preserve");
          }
        } catch (error) {
          report(errorMessage(error), true);
        }
      }
    }
    const content = tab.content;
    const path = tab.path;
    if (content !== tab.savedContent) {
      try {
        await historyRecord(path, tab.savedContent);
      } catch (error) {
        report(errorMessage(error), true);
      }
    }
    savingPaths.add(path);
    try {
      await writeFile(path, content);
      tab.savedContent = content;
      await rememberStamp(path);
    } finally {
      savingPaths.delete(path);
    }
    if (reloadRequest?.path === tab.path) {
      const current = reloadRequest;
      reloadRequest = null;
      current.resolve("keep");
    }
    await refreshGit();
    await syncDocument(tab, "save");
    if (fileName(tab.path).toLowerCase() === "package.json") await loadPackageScripts();
  }

  async function saveActive() {
    const tab = tabs.find((item) => item.path === focusedPath);
    if (!tab) {
      report("No file open", true);
      return;
    }
    if (tab.imageUrl || tab.readOnly) {
      if (tab.readOnly) report("This file is read-only", true);
      return;
    }
    try {
      await saveTab(tab);
      report("Saved", false);
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function formatActive() {
    const tab = tabs.find((item) => item.path === focusedPath);
    if (!tab) {
      report("No file open", true);
      return;
    }
    const formatter = formatterFor(tab.languageId);
    if (!formatter) {
      report(`No formatter for ${tab.languageName}`, true);
      return;
    }
    try {
      const before = tab.content;
      const formatted = await formatter.format(before);
      if (tab.content !== before) {
        report("The file changed while formatting. Format it again.", true);
        return;
      }
      if (formatted !== before) {
        tab.content = formatted;
        bump(tab.path, "preserve");
      }
      report("Formatted", false);
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function runEdit(action: EditorAction) {
    const view = focusedView();
    if (!view || !active) return;
    try {
      await performEditorAction(view, action);
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function runCommand(id: string) {
    if (!commandById(id)) {
      const started = await activateForCommand(id);
      adoptExtensions(started);
      const failed = started.find((item) => item.error);
      if (failed?.error) report(failed.error, true);
    }
    const command = commandById(id);
    if (!command) return;
    const tab = tabs.find((item) => item.path === focusedPath) ?? null;
    try {
      await command.run({
        path: tab?.path ?? null,
        languageId: tab?.languageId ?? null,
        getContent: () => tab?.content ?? "",
        setContent: (next) => {
          if (!tab) {
            report("Open a file first", true);
            return;
          }
          tab.content = next;
          bump(tab.path, "preserve");
        },
      });
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function openAtLine(match: SearchMatch) {
    findOpen = false;
    await openFile(match.path);
    cursorLine = match.line;
    bump(match.path, "line");
  }

  async function openHistory() {
    if (!focusedPath) return;
    try {
      historyEntries = await historyList(focusedPath);
      historyOpen = true;
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function restoreHistory(id: string) {
    const tab = tabs.find((item) => item.path === focusedPath);
    if (!tab) return;
    try {
      tab.content = await historyRead(tab.path, id);
      bump(tab.path, "preserve");
      historyOpen = false;
      report("History restored", false);
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  function openPalette() {
    const builtin: PaletteItem[] = [
      { id: "file.new", title: "New File", run: () => askCreate("file") },
      { id: "file.folder", title: "New Folder", run: () => askCreate("dir") },
      { id: "file.open", title: "Open Folder", run: () => void openFolder() },
      { id: "file.openFile", title: "Open File", run: () => void openSingleFile() },
      { id: "file.save", title: "Save", run: () => void saveActive() },
      { id: "file.history", title: "Local History", run: () => void openHistory() },
      { id: "file.close", title: "Close Tab", run: () => activePath && void closeTab(activePath) },
      { id: "edit.undo", title: "Undo", run: () => void runEdit("undo") },
      { id: "edit.redo", title: "Redo", run: () => void runEdit("redo") },
      { id: "edit.find", title: "Find", run: () => void runEdit("find") },
      { id: "edit.replace", title: "Replace", run: () => void runEdit("replace") },
      { id: "edit.goto", title: "Go to Line", run: () => void runEdit("gotoLine") },
      { id: "edit.format", title: "Format Document", run: () => void formatActive() },
      { id: "edit.comment", title: "Toggle Comment", run: () => void runEdit("comment") },
      { id: "edit.duplicate", title: "Duplicate Line", run: () => void runEdit("duplicate") },
      { id: "edit.deleteLine", title: "Delete Line", run: () => void runEdit("deleteLine") },
      { id: "edit.copyLineUp", title: "Copy Line Up", run: () => void runEdit("copyLineUp") },
      { id: "edit.copyLineDown", title: "Copy Line Down", run: () => void runEdit("copyLineDown") },
      { id: "edit.moveUp", title: "Move Line Up", run: () => void runEdit("moveUp") },
      { id: "edit.moveDown", title: "Move Line Down", run: () => void runEdit("moveDown") },
      { id: "edit.insertLineBelow", title: "Insert Line Below", run: () => void runEdit("insertLineBelow") },
      { id: "edit.insertLineAbove", title: "Insert Line Above", run: () => void runEdit("insertLineAbove") },
      { id: "edit.joinLines", title: "Join Lines", run: () => void runEdit("joinLines") },
      { id: "edit.addCursorAbove", title: "Add Cursor Above", run: () => void runEdit("addCursorAbove") },
      { id: "edit.addCursorBelow", title: "Add Cursor Below", run: () => void runEdit("addCursorBelow") },
      { id: "edit.selectNext", title: "Add Next Occurrence to Selection", run: () => void runEdit("selectNext") },
      { id: "edit.selectAllOccurrences", title: "Select All Occurrences", run: () => void runEdit("selectAllOccurrences") },
      { id: "edit.selectLine", title: "Select Line", run: () => void runEdit("selectLine") },
      { id: "edit.expandSelection", title: "Expand Selection", run: () => void runEdit("expandSelection") },
      { id: "edit.shrinkSelection", title: "Shrink Selection", run: () => void runEdit("shrinkSelection") },
      { id: "edit.jumpToBracket", title: "Go to Matching Bracket", run: () => void runEdit("jumpToBracket") },
      { id: "edit.cursorUndo", title: "Undo Cursor Position", run: () => void runEdit("cursorUndo") },
      { id: "edit.foldAll", title: "Fold All", run: () => void runEdit("foldAll") },
      { id: "edit.unfoldAll", title: "Unfold All", run: () => void runEdit("unfoldAll") },
      { id: "debug.start", title: "Start Debugging", run: () => void startDebugging() },
      { id: "debug.breakpoint", title: "Toggle Breakpoint", run: () => focusedPath && toggleBreakpoint(focusedPath, caretLine) },
      { id: "debug.stepOver", title: "Step Over", run: () => void stepDebugging("over") },
      { id: "debug.stepIn", title: "Step Into", run: () => void stepDebugging("in") },
      { id: "debug.stepOut", title: "Step Out", run: () => void stepDebugging("out") },
      { id: "debug.stop", title: "Stop Debugging", run: () => void stopDebugging() },
      { id: "view.find", title: "Find in Files", run: () => (findOpen = true) },
      { id: "preferences.settings", title: "Settings", run: () => (settingsOpen = true) },
      { id: "preferences.extensions", title: "Extensions", run: () => void showExtensions() },
    ];
    const extra = [...listCommands(), ...advertisedCommands().filter((command) => !listCommands().some((item) => item.id === command.id))]
      .filter((command) => command.id !== "editor.save" && command.id !== "editor.format")
      .map((command) => ({
        id: command.id,
        title: command.title,
        run: () => runCommand(command.id),
      }));
    paletteItems = [...builtin, ...extra].map((item) => ({
      ...item,
      recent: recentCommandIds.includes(item.id),
    }));
    pickerTitle = "Command Palette";
    pickerPlaceholder = "Type a command";
    pickerQuery = null;
    paletteOpen = true;
  }

  function adoptExtensions(started: LoadedExtension[]) {
    if (started.length === 0) return;
    installed = installed.map((item) => started.find((next) => next.id === item.id) ?? item);
    extensionBindings = installed.filter((item) => item.enabled).flatMap((item) => item.keybindings);
    commands = listCommands();
    themeRevision += 1;
  }

  async function refreshExtensions() {
    const denials = loadDenials();
    try {
      await setExtensionDenials(denials);
    } catch {
      /* The editor still enforces the saved choice when the extension calls the API. */
    }
    const loaded = await activateInstalledExtensions({
      list: listExtensions,
      read: readExtensionFile,
      disabled: loadDisabledExtensions(),
      denials,
      readWorkspace: readExtensionWorkspace,
      writeWorkspace: writeExtensionWorkspace,
    });
    installed = loaded.filter((item) => item.id !== "extensions" || item.error);
    extensionBindings = loaded.filter((item) => item.enabled).flatMap((item) => item.keybindings);
    themeRevision += 1;
    commands = listCommands();
    for (const tab of tabs) alignTab(tab);
    const warnings = loaded.map((item) => item.error).filter(Boolean);
    extensionMessage = warnings.join(" ");
    if (warnings.length > 0) report(warnings.join(" "), true);
  }

  async function showExtensions() {
    extensionsOpen = true;
    await refreshExtensions();
  }

  async function addExtension() {
    const selected = await open({ directory: true, multiple: false, title: "Add extension" });
    if (typeof selected !== "string") return;
    await installChosenExtension(selected, "Extension added");
  }

  async function installPackage() {
    const selected = await open({
      directory: false,
      multiple: false,
      title: "Install extension package",
      filters: [{ name: "Zip archive", extensions: ["zip", "quark-extension"] }],
    });
    if (typeof selected !== "string") return;
    await installChosenExtension(selected, "Extension installed");
  }

  async function installChosenExtension(selected: string, success: string) {
    try {
      await installExtension(selected);
      await refreshExtensions();
      extensionMessage = success;
    } catch (error) {
      extensionMessage = errorMessage(error);
    }
  }

  function noticeLanguage(languageId: string) {
    void activateForLanguage(languageId).then((started) => adoptExtensions(started));
  }

  async function changeExtensionPermission(id: string, permission: string, denied: boolean) {
    setPermissionDenied(id, permission, denied);
    await refreshExtensions();
  }

  async function installFromMarketplace(id: string) {
    await marketplaceInstall(id);
    await refreshExtensions();
  }

  async function removeFromMarketplace(id: string) {
    await removeInstalledExtension(id);
    await refreshExtensions();
  }

  async function removeExtension(id: string) {
    try {
      await removeInstalledExtension(id);
      await refreshExtensions();
      extensionMessage = "Extension removed";
    } catch (error) {
      extensionMessage = errorMessage(error);
    }
  }

  async function readRestoredTab(item: { path: string; cursor: number; scrollTop: number; dirtyContent: string | null }): Promise<Tab | null> {
    try {
      if (!(rootPath && isInside(rootPath, item.path))) await allowFile(item.path);
      if (imageMediaType(item.path)) {
        return imageTab(item.path, await loadImageUrl(item.path), item.cursor, item.scrollTop);
      }
      const [readOnly, disk] = await Promise.all([fileIsReadOnly(item.path), readFile(item.path)]);
      const fromPath = languageForPath(item.path);
      return {
        path: item.path,
        name: fileName(item.path),
        content: item.dirtyContent ?? disk,
        savedContent: disk,
        languageId: fromPath?.id ?? "plaintext",
        languageName: fromPath?.name ?? "Plain Text",
        cursor: item.cursor,
        scrollTop: item.scrollTop,
        revision: 1,
        imageUrl: null,
        readOnly,
      };
    } catch {
      return null;
    }
  }

  async function restoreSession() {
    const session = loadSession();
    recentFiles = session.recentFiles;
    recentFolders = session.recentFolders;
    const extensionsReady = refreshExtensions();
    if (session.workspace) {
      try {
        rootEntries = await setWorkspace(session.workspace);
        rootPath = session.workspace;
        void refreshProjectKind();
      } catch {
        rootPath = null;
      }
    }
    const pending = Promise.all(session.tabs.map((item) => readRestoredTab(item)));
    try {
      await extensionsReady;
    } catch {
      /* A broken extension still leaves the last files to open. */
    }
    const loaded = await pending;
    const opened = loaded.filter((tab): tab is Tab => tab !== null).map((tab) => {
      if (tab.imageUrl) return tab;
      const fromPath = languageForPath(tab.path);
      const content = textAfterOpen(tab.path, fromPath?.id ?? null, tab.content);
      const language = fromPath ?? detectedLanguage(content);
      return {
        ...tab,
        content,
        languageId: language?.id ?? "plaintext",
        languageName: language?.name ?? "Plain Text",
      };
    });
    tabs = opened;
    const next = opened.find((tab) => tab.path === session.activePath) ?? opened[0];
    if (next) {
      activePath = next.path;
      bump(next.path, "restore");
    }
    if (rootPath) {
      void loadEditorConfig(rootPath);
      void refreshGit();
    }
    for (const tab of opened) {
      void rememberStamp(tab.path);
      if (tab.imageUrl) continue;
      noticeLanguage(tab.languageId);
      void syncDocument(tab, "open");
    }
  }

  async function revealWindow() {
    try {
      const appWindow = getCurrentWindow();
      await appWindow.show();
      await appWindow.setFocus();
    } catch {
      /* A browser preview has no desktop window. */
    }
  }

  async function loadEditorConfig(root: string) {
    try {
      const source = await readFile(joinPath(root, ".editorconfig"));
      editorConfig = await parseEditorConfig(source);
    } catch {
      editorConfig = null;
    }
  }

  async function refreshGit() {
    if (!rootPath) {
      gitChanges = [];
      gitFiles = {};
      gitReady = false;
      gitBranch = "";
      gitBranchNames = [];
      gitAhead = 0;
      gitBehind = 0;
      gitUpstream = false;
      gitMerging = false;
      gitLogEntries = [];
      gitStashes = [];
      return;
    }
    try {
      const changes = await gitStatus();
      const next: Record<string, GitStatus> = {};
      for (const change of changes) next[pathKey(change.path)] = change.status;
      gitChanges = changes;
      gitFiles = next;
    } catch {
      gitChanges = [];
      gitFiles = {};
    }
    try {
      const info = await gitBranches();
      gitReady = true;
      gitBranch = info.current;
      gitBranchNames = info.names;
      gitAhead = info.ahead;
      gitBehind = info.behind;
      gitUpstream = info.upstream;
      gitMerging = info.merging;
      gitLogEntries = await gitLog();
    } catch {
      gitReady = false;
      gitBranch = "";
      gitBranchNames = [];
      gitAhead = 0;
      gitBehind = 0;
      gitUpstream = false;
      gitMerging = false;
      gitLogEntries = [];
    }
    if (!gitReady) {
      gitStashes = [];
      return;
    }
    try {
      gitStashes = await gitStashList();
    } catch {
      gitStashes = [];
    }
  }

  function clearGitNotice() {
    gitNotice = "";
    gitRejected = false;
  }

  function pushWasRejected(text: string) {
    return /rejected|non-fast-forward|fetch first|not a fast-forward/i.test(text);
  }

  function gitNeedsLogin(text: string) {
    return /authentication failed|could not read username|could not read password|terminal prompts disabled|invalid username or token|invalid username or password|password authentication was removed|authentication required|user cancelled dialog|interactivity has been disabled|failed to execute prompt script|authorization failed|bad credentials|http basic: access denied|returned error: 401/i.test(text);
  }

  function gitRejectedLogin(text: string) {
    return /authentication failed|invalid username or token|invalid username or password|bad credentials|http basic: access denied|returned error: 401/i.test(text);
  }

  function gitSuccess(text: string) {
    const trimmed = text.trim();
    if (!trimmed || trimmed === "git failed" || trimmed.endsWith(" finished")) return "";
    return trimmed;
  }

  function askGitLogin(error: string, username = "", remember = true) {
    return new Promise<GitLogin | null>((resolve) => {
      gitLogin = { error, username, remember, resolve };
    });
  }

  function finishGitLogin(login: GitLogin | null) {
    const pending = gitLogin;
    gitLogin = null;
    pending?.resolve(login);
  }

  async function withGitLogin(run: (login?: GitLogin) => Promise<string>) {
    let login: GitLogin | undefined;
    let attempt = 0;
    for (;;) {
      try {
        return await run(login);
      } catch (error) {
        const text = errorMessage(error);
        if (!gitNeedsLogin(text)) throw error;
        attempt += 1;
        const message = attempt > 1 || gitRejectedLogin(text)
          ? "That username or password was not accepted. Enter the correct one to update the saved login."
          : "";
        const next = await askGitLogin(message, login?.username ?? "", login?.remember ?? true);
        if (!next) throw error;
        login = next;
      }
    }
  }

  async function refreshWorktree() {
    await refreshGit();
    if (rootPath) await refreshTree(rootPath);
    for (const tab of [...tabs]) {
      try {
        if (tab.imageUrl) {
          const modified = (await fileStamp(tab.path)).modifiedMs;
          const previous = stamps.get(tab.path);
          if (previous !== undefined && previous !== modified) await reloadTab(tab.path);
          continue;
        }
        const text = await readFile(tab.path);
        if (text === tab.savedContent) {
          await rememberStamp(tab.path);
          continue;
        }
        if (tab.content !== tab.savedContent) continue;
        await reloadTab(tab.path);
      } catch {
        continue;
      }
    }
  }

  async function checkoutBranch(name: string) {
    try {
      await gitCheckout(name);
      clearGitNotice();
      gitOutput = "";
      await refreshWorktree();
      report(`Checked out ${name}`, false);
    } catch (error) {
      gitOutput = errorMessage(error);
      report(gitOutput, true);
    }
  }

  async function transferGit(action: "push" | "pull") {
    if (!gitUpstream) {
      gitOutput = "";
      gitRejected = false;
      gitNotice = action === "pull" ? "There is nothing to pull. This branch has no upstream." : noUpstreamNotice;
      return;
    }
    try {
      gitOutput = gitSuccess(await withGitLogin((login) => (action === "push" ? gitPush(login) : gitPull(login))));
      clearGitNotice();
      if (action === "pull") await refreshWorktree();
      else await refreshGit();
      report(action === "push" ? "Pushed" : "Pulled", false);
    } catch (error) {
      const text = errorMessage(error);
      gitOutput = text;
      if (action === "push" && pushWasRejected(text)) {
        gitNotice = "The remote has commits that are not on this branch. Pull, then push.";
        gitRejected = true;
      } else {
        clearGitNotice();
      }
      report(text, true);
      if (action === "pull") await refreshWorktree();
    }
  }

  async function syncGit() {
    if (!gitUpstream) {
      gitOutput = "";
      gitRejected = false;
      gitNotice = noUpstreamNotice;
      return;
    }
    try {
      gitOutput = gitSuccess(await withGitLogin((login) => gitPull(login)));
      clearGitNotice();
      await refreshWorktree();
    } catch (error) {
      const text = errorMessage(error);
      gitOutput = text;
      clearGitNotice();
      report(text, true);
      await refreshWorktree();
      return;
    }
    if (gitMerging) return;
    try {
      gitOutput = gitSuccess(await withGitLogin((login) => gitPush(login)));
      await refreshGit();
      report("Synced", false);
    } catch (error) {
      const text = errorMessage(error);
      gitOutput = text;
      if (pushWasRejected(text)) {
        gitNotice = "The remote has commits that are not on this branch. Pull, then push.";
        gitRejected = true;
      }
      report(text, true);
    }
  }

  async function publishBranch() {
    try {
      gitOutput = gitSuccess(await withGitLogin((login) => gitPublish(login)));
      clearGitNotice();
      await refreshGit();
      report("Published", false);
    } catch (error) {
      const text = errorMessage(error);
      gitOutput = text;
      if (pushWasRejected(text)) {
        gitNotice = "The remote has commits that are not on this branch. Pull, then push.";
        gitRejected = true;
      } else {
        gitNotice = text;
        gitRejected = false;
      }
      report(text, true);
    }
  }

  async function deleteBranch(name: string) {
    if (!name || name === gitBranch) return;
    if (!(await confirmChoice(`Delete branch ${name}?`))) return;
    try {
      await gitDeleteBranch(name);
      gitOutput = "";
      clearGitNotice();
      await refreshGit();
    } catch (error) {
      gitOutput = errorMessage(error);
      report(gitOutput, true);
    }
  }

  async function abortMerge() {
    try {
      await gitAbortMerge();
      gitOutput = "";
      clearGitNotice();
      await refreshWorktree();
      report("Merge aborted", false);
    } catch (error) {
      gitOutput = errorMessage(error);
      report(gitOutput, true);
    }
  }

  async function rememberStamp(path: string) {
    try {
      stamps.set(path, (await fileStamp(path)).modifiedMs);
    } catch {
      stamps.delete(path);
    }
  }

  function askReload(path: string, name: string): Promise<"reload" | "keep"> {
    return new Promise((resolve) => {
      reloadRequest = { path, name, resolve };
    });
  }

  async function reloadTab(path: string) {
    const tab = tabs.find((item) => item.path === path);
    if (!tab) return;
    if (tab.imageUrl) {
      const url = await loadImageUrl(path);
      releaseImage(tab);
      tab.imageUrl = url;
      await rememberStamp(path);
      return;
    }
    const text = await readFile(path);
    tab.content = text;
    tab.savedContent = text;
    if (activePath === path || secondaryPath === path) bump(path, "preserve");
    await rememberStamp(path);
    await syncDocument(tab, documentVersions.has(path) ? "change" : "open");
  }

  async function pollStamps() {
    if (reloadRequest || polling) return;
    polling = true;
    try {
      await checkStamps();
    } finally {
      polling = false;
    }
  }

  async function checkStamps() {
    for (const tab of [...tabs]) {
      if (savingPaths.has(tab.path)) continue;
      let modified = 0;
      try {
        modified = (await fileStamp(tab.path)).modifiedMs;
      } catch {
        continue;
      }
      const previous = stamps.get(tab.path);
      if (previous === undefined) {
        stamps.set(tab.path, modified);
        continue;
      }
      if (previous === modified) continue;
      if (tab.content === tab.savedContent) {
        await reloadTab(tab.path);
      } else {
        const choice = await askReload(tab.path, tab.name);
        reloadRequest = null;
        if (choice === "reload") await reloadTab(tab.path);
        else if (stamps.get(tab.path) === previous) stamps.set(tab.path, modified);
      }
    }
  }

  async function flushDocument(path: string) {
    clearTimeout(changeTimers.get(path));
    changeTimers.delete(path);
    const tab = tabs.find((item) => item.path === path);
    if (!tab || tab.imageUrl) return;
    await syncDocument(tab, documentVersions.has(tab.path) ? "change" : "open");
  }

  async function syncDocument(tab: { path: string; languageId: string; content: string }, kind: "open" | "change" | "save" | "close") {
    if (!rootPath || !isInside(rootPath, tab.path)) return;
    const language = lspLanguage(tab.languageId);
    if (!language) return;
    const version = (documentVersions.get(tab.path) ?? 0) + (kind === "close" ? 0 : 1);
    documentVersions.set(tab.path, version);
    try {
      if (kind === "open") {
        const opened = await lspOpen(tab.path, language, tab.content, version);
        const family = serverFamily(tab.languageId) ?? language;
        if (opened.available) {
          if (missingServers[family]) {
            const next = { ...missingServers };
            delete next[family];
            missingServers = next;
          }
        } else {
          missingServers = { ...missingServers, [family]: true };
        }
      } else if (kind === "change") {
        await lspChange(tab.path, language, tab.content, version);
      } else if (kind === "save") {
        await lspSave(tab.path, language, tab.content);
      } else {
        await lspClose(tab.path, language);
        documentVersions.delete(tab.path);
      }
    } catch (error) {
      if (kind === "open") {
        const family = serverFamily(tab.languageId) ?? language;
        missingServers = { ...missingServers, [family]: true };
      }
      report(errorMessage(error), true);
    }
  }

  async function workingCopy(path: string) {
    const tab = tabs.find((item) => item.path === path);
    if (tab && !tab.imageUrl) return tab.content;
    try {
      return await readFile(path);
    } catch {
      return "";
    }
  }

  async function showChanges() {
    if (!focusedPath) return;
    try {
      diffView = {
        name: fileName(focusedPath),
        before: await gitHeadFile(focusedPath),
        after: await workingCopy(focusedPath),
        beforeLabel: "HEAD",
        afterLabel: "Working copy",
      };
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function showFileDiff(path: string, mode: "staged" | "unstaged" | "untracked") {
    try {
      const name = fileName(path);
      if (mode === "staged") {
        diffView = {
          name,
          before: await gitHeadFile(path),
          after: await gitIndexFile(path),
          beforeLabel: "HEAD",
          afterLabel: "Staged",
        };
      } else if (mode === "untracked") {
        diffView = {
          name,
          before: "",
          after: await workingCopy(path),
          beforeLabel: "Index",
          afterLabel: "Working copy",
        };
      } else {
        diffView = {
          name,
          before: await gitIndexFile(path),
          after: await workingCopy(path),
          beforeLabel: "Index",
          afterLabel: "Working copy",
        };
      }
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function takeSide(path: string, side: "ours" | "theirs") {
    const label = side === "ours" ? "the current branch's version" : "the incoming version";
    if (!(await confirmChoice(`Use ${label} of ${fileName(path)}?`))) return;
    try {
      await gitTakeSide(path, side);
      gitOutput = "";
      await refreshWorktree();
    } catch (error) {
      gitOutput = errorMessage(error);
      report(gitOutput, true);
    }
  }

  async function mergeBranch(name: string) {
    if (!name || name === gitBranch) return;
    if (!(await confirmChoice(`Merge ${name} into ${gitBranch || "the current branch"}?`))) return;
    try {
      gitOutput = await gitMerge(name);
      clearGitNotice();
      await refreshWorktree();
      report(`Merged ${name}`, false);
    } catch (error) {
      gitOutput = errorMessage(error);
      report(gitOutput, true);
      await refreshWorktree();
    }
  }

  async function fetchGit() {
    try {
      gitOutput = gitSuccess(await withGitLogin((login) => gitFetch(login)));
      clearGitNotice();
      await refreshGit();
      report("Fetched", false);
    } catch (error) {
      gitOutput = errorMessage(error);
      report(gitOutput, true);
    }
  }

  async function stashChanges() {
    try {
      gitOutput = await gitStash();
      clearGitNotice();
      await refreshWorktree();
      report("Stashed", false);
    } catch (error) {
      gitOutput = errorMessage(error);
      report(gitOutput, true);
    }
  }

  async function restoreStash(id: string) {
    if (!(await confirmChoice(`Restore ${id}?`))) return;
    try {
      gitOutput = await gitStashPop(id);
      clearGitNotice();
      await refreshWorktree();
      report("Restored stash", false);
    } catch (error) {
      gitOutput = errorMessage(error);
      report(gitOutput, true);
      await refreshWorktree();
    }
  }

  async function applyReplace(query: string, replacement: string, options: TextMatchOptions) {
    const skip = tabs.filter((tab) => tab.content !== tab.savedContent).map((tab) => tab.path);
    const result = await replaceApply(query, replacement, skip, options);
    for (const tab of tabs) {
      if (skip.includes(tab.path)) continue;
      try {
        const text = await readFile(tab.path);
        if (text !== tab.content) {
          tab.content = text;
          tab.savedContent = text;
          bump(tab.path, "preserve");
        }
      } catch {
        continue;
      }
    }
    await refreshGit();
    return `Replaced ${result.replacements} in ${result.files} files. Skipped ${result.skipped}.`;
  }

  function reorderTabs(from: string, to: string) {
    if (from === to) return;
    const next = [...tabs];
    const fromIndex = next.findIndex((tab) => tab.path === from);
    const toIndex = next.findIndex((tab) => tab.path === to);
    if (fromIndex < 0 || toIndex < 0) return;
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    tabs = next;
  }

  function bump(path: string, mode: "start" | "preserve" | "restore" | "line") {
    cursor = mode;
    const tab = tabs.find((item) => item.path === path);
    if (tab) tab.revision += 1;
  }

  function jumpToLine(line: number) {
    cursorLine = line;
    if (focusedPath) bump(focusedPath, "line");
  }

  function assignFocused(path: string) {
    if (focusedPane === "secondary" && secondaryPath) {
      if (path === activePath) {
        focusedPane = "primary";
        return;
      }
      secondaryPath = path;
      return;
    }
    if (secondaryPath && path === secondaryPath) {
      focusedPane = "secondary";
      return;
    }
    activePath = path;
  }

  function bindView(path: string, view: EngineView) {
    for (const [key, existing] of views) {
      if (existing === view) views.delete(key);
    }
    views.set(path, view);
  }

  function focusedView() {
    return focusedPath ? views.get(focusedPath) : undefined;
  }

  function caretPosition() {
    const view = focusedView();
    if (!view || !active) return null;
    const language = lspLanguage(active.languageId);
    if (!language) return null;
    const head = view.state.selection.main.head;
    const line = view.state.doc.lineAt(head);
    return {
      language,
      path: active.path,
      line: line.number - 1,
      character: head - line.from,
      anchor: view.state.selection.main.anchor,
      head,
    };
  }

  function invalidateFiles() {
    fileList = null;
  }

  async function quickOpen() {
    if (!rootPath) {
      report("Open a folder first", true);
      return;
    }
    if (!fileList) fileList = await listWorkspaceFiles();
    const root = rootPath;
    const recent = new Set(recentFiles.map((path) => pathKey(path)));
    paletteItems = fileList.map((relative) => {
      const path = joinPath(root, relative);
      return {
        id: path,
        title: relative,
        recent: recent.has(pathKey(path)),
        run: () => openFile(path),
      };
    });
    pickerTitle = "Go to File";
    pickerPlaceholder = "File name";
    pickerQuery = null;
    paletteOpen = true;
  }

  async function documentSymbols() {
    const caret = caretPosition();
    if (!caret) return;
    const result = await lspRequest(caret.language, "textDocument/documentSymbol", {
      textDocument: { uri: pathToUri(caret.path) },
    });
    const symbols = flattenSymbols(result);
    paletteItems = symbols.map((symbol) => ({
      id: `${symbol.line}:${symbol.name}`,
      title: symbol.name,
      run: () => {
        cursorLine = symbol.line;
        bump(caret.path, "line");
      },
    }));
    pickerTitle = "Go to Symbol";
    pickerPlaceholder = "Symbol";
    pickerQuery = null;
    paletteOpen = true;
  }

  function workspaceSymbols() {
    const caret = caretPosition();
    if (!caret) return;
    pickerTitle = "Workspace Symbols";
    pickerPlaceholder = "Symbol";
    paletteItems = [];
    pickerQuery = (query) => {
      clearTimeout(workspaceSymbolTimer);
      workspaceSymbolTimer = setTimeout(() => {
        void lspRequest(caret.language, "workspace/symbol", { query }).then((result) => {
          const locations = codeLocations(result, uriToPath);
          paletteItems = locations.map((location) => ({
            id: `${location.path}:${location.line}`,
            title: `${fileName(location.path)}:${location.line}`,
            run: () => openAtLine({ path: location.path, line: location.line, preview: "" }),
          }));
        });
      }, 150);
    };
    paletteOpen = true;
  }

  async function goToDefinition() {
    const caret = caretPosition();
    if (!caret) return;
    const result = await lspRequest(caret.language, "textDocument/definition", {
      textDocument: { uri: pathToUri(caret.path) },
      position: { line: caret.line, character: caret.character },
    });
    const location = codeLocations(result, uriToPath)[0];
    if (!location) {
      report("No definition", true);
      return;
    }
    await openAtLine({ path: location.path, line: location.line, preview: "" });
  }

  async function findReferences() {
    const caret = caretPosition();
    if (!caret) return;
    const result = await lspRequest(caret.language, "textDocument/references", {
      textDocument: { uri: pathToUri(caret.path) },
      position: { line: caret.line, character: caret.character },
      context: { includeDeclaration: true },
    });
    const locations = codeLocations(result, uriToPath);
    paletteItems = locations.map((location) => ({
      id: `${location.path}:${location.line}`,
      title: `${location.path}:${location.line}`,
      run: () => openAtLine({ path: location.path, line: location.line, preview: "" }),
    }));
    pickerTitle = "References";
    pickerPlaceholder = "Reference";
    pickerQuery = null;
    paletteOpen = true;
  }

  async function renameSymbol() {
    const view = focusedView();
    if (!view || !active) return;
    const head = view.state.selection.main.head;
    const text = view.state.doc.toString();
    for (const provider of renameProvidersFor(active.languageId)) {
      const ranges = await provider.provide({ text, offset: head, languageId: active.languageId });
      if (ranges && ranges.length > 0) {
        nameError = "";
        nameRequest = { kind: "local", path: text.slice(ranges[0].from, ranges[0].to), ranges };
        return;
      }
    }
    const language = lspLanguage(active.languageId);
    if (!language) {
      const word = wordAround(text, head);
      const ranges = wordOccurrences(text, word.text);
      if (ranges.length === 0) {
        report("Cannot rename this symbol", true);
        return;
      }
      nameError = "";
      nameRequest = { kind: "local", path: word.text, ranges };
      return;
    }
    const line = view.state.doc.lineAt(head);
    const prepared = await lspRequest(language, "textDocument/prepareRename", {
      textDocument: { uri: pathToUri(active.path) },
      position: { line: line.number - 1, character: head - line.from },
    });
    if (!prepared) {
      report("Cannot rename this symbol", true);
      return;
    }
    const current = view.state.sliceDoc(Math.min(view.state.selection.main.anchor, head), Math.max(view.state.selection.main.anchor, head));
    nameError = "";
    nameRequest = { kind: "symbol", path: current || "symbol" };
  }

  async function finishRename(nextName: string) {
    const caret = caretPosition();
    nameRequest = null;
    if (!caret) return;
    const edit = await lspRequest(caret.language, "textDocument/rename", {
      textDocument: { uri: pathToUri(caret.path) },
      position: { line: caret.line, character: caret.character },
      newName: nextName,
    });
    await applyServerEdit(edit);
  }

  async function quickFix() {
    const view = focusedView();
    if (!view || !active) return;
    const head = view.state.selection.main.head;
    const anchor = view.state.selection.main.anchor;
    const from = Math.min(anchor, head);
    const to = Math.max(anchor, head);
    const text = view.state.doc.toString();
    const provided: { title: string; edits: { from: number; to: number; insert: string }[] }[] = [];
    for (const provider of codeActionProvidersFor(active.languageId)) {
      provided.push(...(await provider.provide({ text, from, to, languageId: active.languageId })));
    }
    if (provided.length > 0) {
      paletteItems = provided.map((action, index) => ({
        id: String(index),
        title: action.title,
        run: () => view.applyEdits(action.edits),
      }));
      pickerTitle = "Quick Fix";
      pickerPlaceholder = "Fix";
      pickerQuery = null;
      paletteOpen = true;
      return;
    }
    const caret = caretPosition();
    if (!caret) {
      report("No quick fixes", false);
      return;
    }
    const diagnosticsForFile = (diagnostics[pathKey(caret.path)]?.items ?? []).map((item) => ({
      range: {
        start: { line: item.line - 1, character: item.character },
        end: {
          line: (item.endLine ?? item.line) - 1,
          character: item.endCharacter ?? item.character + 1,
        },
      },
      message: item.message,
      severity: item.severity,
    }));
    const result = await lspRequest(caret.language, "textDocument/codeAction", {
      textDocument: { uri: pathToUri(caret.path) },
      range: {
        start: { line: caret.line, character: caret.character },
        end: { line: caret.line, character: caret.character },
      },
      context: { diagnostics: diagnosticsForFile },
    });
    const actions = Array.isArray(result) ? result : [];
    if (actions.length === 0) {
      report("No quick fixes", false);
      return;
    }
    paletteItems = actions.map((action, index) => ({
      id: String(index),
      title: typeof action.title === "string" ? action.title : "Code action",
      run: () => {
        if (action.edit) void applyServerEdit(action.edit);
        else if (action.command) report("Code action is a server command", true);
      },
    }));
    pickerTitle = "Quick Fix";
    pickerPlaceholder = "Fix";
    pickerQuery = null;
    paletteOpen = true;
  }

  async function applyServerEdit(edit: unknown) {
    for (const group of workspaceChanges(edit)) {
      const path = uriToPath(group.uri);
      const tab = tabs.find((item) => pathKey(item.path) === pathKey(path));
      if (tab) {
        tab.content = applyTextEdits(tab.content, group.edits);
        bump(tab.path, "preserve");
        continue;
      }
      try {
        const text = await readFile(path);
        await writeFile(path, applyTextEdits(text, group.edits));
      } catch (error) {
        report(errorMessage(error), true);
      }
    }
  }

  async function loadBlame(path: string, line: number) {
    try {
      const blame = await gitBlame(path, line);
      blameText = focusedPath === path && blame.author ? `${blame.author} · ${blame.summary}` : "";
    } catch {
      blameText = "";
    }
  }

  async function stageFile(path: string) {
    try {
      await gitAdd(path);
      await refreshGit();
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function unstageFile(path: string) {
    try {
      await gitUnstage(path);
      await refreshGit();
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function discardFile(path: string) {
    const change = gitChanges.find((item) => item.path === path);
    if (!change) return;
    if (!(await confirmChoice(`Discard changes in ${fileName(path)}?`))) return;
    try {
      if (change.status === "untracked") {
        await deletePath(path);
        const tab = tabs.find((item) => item.path === path);
        if (tab) {
          tab.savedContent = tab.content;
          await closeTab(path);
        }
      } else {
        await gitDiscard(path);
        if (tabs.some((tab) => tab.path === path)) await reloadTab(path);
      }
      await refreshGit();
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function commitChanges(message: string) {
    try {
      await gitCommit(message);
      await refreshGit();
      report("Committed", false);
    } catch (error) {
      report(errorMessage(error), true);
      throw error;
    }
  }

  function toggleSplit() {
    if (secondaryPath) {
      secondaryPath = null;
      focusedPane = "primary";
      return;
    }
    const other = tabs.find((tab) => tab.path !== activePath);
    if (!other) {
      report("Open another file to split", true);
      return;
    }
    secondaryPath = other.path;
    focusedPane = "secondary";
  }

  async function copyTreePath(path: string) {
    treeMenu = null;
    try {
      await navigator.clipboard.writeText(path);
      report("Path copied", false);
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function deleteTreePath(path: string, isDir = false) {
    const chosen = selectedPaths.some((item) => pathsEqual(item.path, path))
      ? selectionRoots(selectedPaths)
      : [{ path, isDir }];
    treeMenu = null;
    const affected = tabs.filter((tab) =>
      chosen.some((item) => pathKey(tab.path) === pathKey(item.path) || isInside(item.path, tab.path)),
    );
    for (const tab of affected) {
      if (tab.content === tab.savedContent) continue;
      const choice = await askSave(`${tab.name} has unsaved changes.`);
      if (choice === "cancel") return;
      if (choice === "save") await saveTab(tab);
    }
    const label = chosen.length === 1 ? fileName(chosen[0].path) : `${chosen.length} items`;
    if (!(await confirmChoice(`Delete ${label}?`))) return;
    try {
      for (const item of chosen) await deletePath(item.path);
      for (const tab of [...affected]) {
        tab.savedContent = tab.content;
        await closeTab(tab.path);
      }
      selectedPaths = selectedPaths.filter(
        (item) => !chosen.some((deleted) => pathsEqual(deleted.path, item.path) || (deleted.isDir && isInside(deleted.path, item.path))),
      );
      const anchor = selectedPaths.at(-1);
      selectedPath = anchor?.path ?? null;
      selectedIsDir = anchor?.isDir ?? false;
      invalidateFiles();
      void refreshProjectKind();
      if (rootPath) await refreshTree(chosen.length === 1 ? directoryName(chosen[0].path) : rootPath);
      await refreshGit();
    } catch (error) {
      report(errorMessage(error), true);
      if (rootPath) await refreshTree(rootPath);
    }
  }

  function retargetOpenPaths(from: string, to: string) {
    for (const tab of tabs) {
      const moved = retargetPath(tab.path, from, to);
      if (moved !== tab.path) {
        const previous = tab.path;
        views.delete(previous);
        stamps.delete(previous);
        clearTimeout(autoSaveTimers.get(previous));
        autoSaveTimers.delete(previous);
        clearTimeout(changeTimers.get(previous));
        changeTimers.delete(previous);
        const closing = { path: previous, languageId: tab.languageId, content: tab.content };
        tab.path = moved;
        tab.name = fileName(moved);
        void syncDocument(closing, "close").then(() => syncDocument(tab, "open"));
        void rememberStamp(moved);
      }
    }
    if (activePath) activePath = retargetPath(activePath, from, to);
    if (secondaryPath) secondaryPath = retargetPath(secondaryPath, from, to);
    selectedPaths = selectedPaths.map((item) => ({ ...item, path: retargetPath(item.path, from, to) }));
    if (selectedPath) selectedPath = retargetPath(selectedPath, from, to);
  }

  async function submitTreeName(name: string) {
    const request = nameRequest;
    if (!request) return;
    if (request.kind === "branch") {
      nameError = "";
      try {
        await gitCreateBranch(name);
        nameRequest = null;
        gitOutput = "";
        clearGitNotice();
        await refreshWorktree();
        report(`Created ${name}`, false);
      } catch (error) {
        nameError = errorMessage(error);
      }
      return;
    }
    if (request.kind === "symbol") {
      await finishRename(name);
      return;
    }
    if (request.kind === "local" && request.ranges) {
      const view = focusedView();
      if (view) view.applyEdits(request.ranges.map((range) => ({ from: range.from, to: range.to, insert: name })));
      nameRequest = null;
      return;
    }
    if ((request.kind === "rename" || request.kind === "duplicate") && request.path) {
      const next = joinPath(directoryName(request.path), name);
      nameError = "";
      try {
        const target =
          request.kind === "rename" ? await renamePath(request.path, next) : await duplicatePath(request.path, next);
        if (request.kind === "rename") retargetOpenPaths(request.path, target);
        nameRequest = null;
        invalidateFiles();
        void refreshProjectKind();
        await refreshTree(directoryName(target));
        if (request.kind === "duplicate") await openFile(target);
      } catch (error) {
        nameError = errorMessage(error);
      }
      return;
    }
    await submitName(name);
  }

  const noBreakpoints: number[] = [];

  function breakpointLines(path: string) {
    return debugPoints.find((item) => pathKey(item.path) === pathKey(path))?.lines ?? noBreakpoints;
  }

  function stoppedLineFor(path: string) {
    if (!stoppedAt || pathKey(stoppedAt.path) !== pathKey(path)) return null;
    return stoppedAt.line;
  }

  function resolveDebugPath(path: string) {
    if (/^[A-Za-z]:[\\/]/.test(path) || path.startsWith("/") || path.startsWith("\\\\")) return path;
    if (!rootPath) return path;
    const root = rootPath.replace(/[\\/]+$/, "");
    const slash = root.includes("\\") ? "\\" : "/";
    const rest = path.replace(/^\.[\\/]/, "").replace(/^[\\/]+/, "").replace(/[\\/]/g, slash);
    return `${root}${slash}${rest}`;
  }

  function toggleBreakpoint(path: string, line: number) {
    const index = debugPoints.findIndex((item) => pathKey(item.path) === pathKey(path));
    const current = index >= 0 ? debugPoints[index].lines : [];
    const lines = current.includes(line)
      ? current.filter((item) => item !== line)
      : [...current, line].sort((left, right) => left - right);
    if (lines.length === 0) debugPoints = debugPoints.filter((item) => pathKey(item.path) !== pathKey(path));
    else if (index >= 0) debugPoints[index] = { path, lines };
    else debugPoints = [...debugPoints, { path, lines }];
    if (debugStatus !== "idle") void debugBreakpoints(debugPoints).catch((error) => report(errorMessage(error), true));
  }

  function debuggableLanguage(languageId: string | null) {
    if (languageId === "python" || languageId === "go" || languageId === "php") return languageId;
    if (
      languageId === "javascript" ||
      languageId === "javascriptreact" ||
      languageId === "typescript" ||
      languageId === "typescriptreact"
    ) {
      return languageId;
    }
    return null;
  }

  function showDebugPane() {
    bottomMode = "output";
    sidebarMode = "debug";
    if (!settings.showTerminal) updateSettings({ ...settings, showTerminal: true });
  }

  async function showDebugFrame(frame: DebugFrame) {
    debugFrameId = frame.id;
    if (frame.path) {
      await openFile(resolveDebugPath(frame.path));
      cursorLine = frame.line;
      bump(resolveDebugPath(frame.path), "line");
    }
    try {
      debugLocals = await debugVariables(frame.id);
    } catch (error) {
      debugLocals = [];
      report(errorMessage(error), true);
    }
  }

  async function refreshDebugPause(path: string, line: number) {
    debugStatus = "paused";
    const resolved = path ? resolveDebugPath(path) : "";
    if (resolved) stoppedAt = { path: resolved, line };
    showDebugPane();
    try {
      debugFrames = await debugStack();
    } catch {
      debugFrames = [];
    }
    const frame =
      debugFrames.find((item) => resolved && pathKey(resolveDebugPath(item.path)) === pathKey(resolved)) ?? debugFrames[0];
    if (frame) await showDebugFrame(frame);
    else if (resolved) {
      await openFile(resolved);
      cursorLine = line;
      bump(resolved, "line");
    }
  }

  function finishDebugging() {
    debugStatus = "idle";
    stoppedAt = null;
    debugFrames = [];
    debugLocals = [];
    debugFrameId = null;
  }

  async function startDebugging() {
    if (debugStatus === "paused") {
      await continueDebugging();
      return;
    }
    const tab = tabs.find((item) => item.path === focusedPath);
    if (!tab) {
      report("Open a file first", true);
      return;
    }
    const language = debuggableLanguage(tab.languageId);
    if (!language) {
      report("This file cannot be debugged.", true);
      return;
    }
    debugOutput = "";
    debugStatus = "running";
    stoppedAt = null;
    debugFrames = [];
    debugLocals = [];
    showDebugPane();
    try {
      await debugStart(tab.path, language, debugPoints);
      report(`Debugging ${tab.name}`, false);
    } catch (error) {
      finishDebugging();
      report(errorMessage(error), true);
    }
  }

  async function continueDebugging() {
    debugStatus = "running";
    stoppedAt = null;
    try {
      await debugContinue();
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function stepDebugging(kind: "over" | "in" | "out") {
    if (debugStatus !== "paused") return;
    debugStatus = "running";
    stoppedAt = null;
    try {
      await debugStep(kind);
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function pauseDebugging() {
    try {
      await debugPause();
    } catch (error) {
      report(errorMessage(error), true);
    }
  }

  async function stopDebugging() {
    try {
      await debugStop();
    } catch (error) {
      report(errorMessage(error), true);
    }
    finishDebugging();
  }

  async function openDebugLocation(path: string, line: number) {
    const resolved = resolveDebugPath(path);
    await openFile(resolved);
    cursorLine = line;
    bump(resolved, "line");
  }

  function runWindowCommand(command: string) {
    rememberCommand(command);
    if (command === "file.save") void saveActive();
    else if (command === "edit.format") void formatActive();
    else if (command === "view.palette") openPalette();
    else if (command === "file.quickOpen") void quickOpen();
    else if (command === "edit.symbols") void documentSymbols();
    else if (command === "edit.workspaceSymbols") workspaceSymbols();
    else if (command === "edit.definition") void goToDefinition();
    else if (command === "edit.references") void findReferences();
    else if (command === "edit.rename") void renameSymbol();
    else if (command === "edit.quickFix") void quickFix();
    else if (command === "debug.start") void startDebugging();
    else if (command === "debug.breakpoint") {
      if (focusedPath) toggleBreakpoint(focusedPath, caretLine);
    } else if (command === "debug.stepOver") void stepDebugging("over");
    else if (command === "debug.stepIn") void stepDebugging("in");
    else if (command === "debug.stepOut") void stepDebugging("out");
    else if (command === "debug.stop") void stopDebugging();
    else void runCommand(command);
  }

  async function confirmChoice(message: string): Promise<boolean> {
    try {
      return await Promise.resolve(window.confirm(message));
    } catch (error) {
      report(errorMessage(error), true);
      return false;
    }
  }

  function updateKeybinding(command: string, chord: string | null) {
    const keybindings = { ...settings.keybindings };
    if (!chord) delete keybindings[command];
    else keybindings[command] = chord;
    updateSettings({ ...settings, keybindings });
  }

  function startSidebarResize(event: PointerEvent) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = settings.sidebarWidth;
    const move = (ev: PointerEvent) => {
      const delta = settings.sidebarSide === "right" ? startX - ev.clientX : ev.clientX - startX;
      settings.sidebarWidth = clampSidebarWidth(startWidth + delta);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      updateSettings(settings);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function startTerminalResize(event: PointerEvent) {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = settings.terminalHeight;
    const move = (ev: PointerEvent) => {
      settings.terminalHeight = clampTerminalHeight(startHeight + startY - ev.clientY);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      updateSettings(settings);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function newTerminal() {
    updateSettings({ ...settings, showTerminal: true });
    terminalApi?.open();
  }

  async function runPackageScript(name: string) {
    const command = scriptCommand(name, hostPlatform());
    if (!command) {
      report("That script name is not allowed.", true);
      return;
    }
    if (!terminalApi) return;
    updateSettings({ ...settings, showTerminal: true });
    await terminalApi.run(`${command}\r`);
  }

  let treePointer: { path: string; isDir: boolean; id: number; x: number; y: number; active: boolean } | null = null;
  let suppressTreeClick = false;

  function startTreePointer(event: PointerEvent) {
    if (event.button !== 0 || sidebarMode !== "files") return;
    const row = (event.target as Element | null)?.closest<HTMLElement>("[data-drop-path]");
    const path = row?.dataset.dropPath;
    if (!path || !row) return;
    treePointer = { path, isDir: row.dataset.dropDir === "true", id: event.pointerId, x: event.clientX, y: event.clientY, active: false };
    window.addEventListener("pointermove", trackTreePointer);
    window.addEventListener("pointerup", finishTreePointer);
    window.addEventListener("pointercancel", finishTreePointer);
  }

  function trackTreePointer(event: PointerEvent) {
    const drag = treePointer;
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.active && dx * dx + dy * dy < 25) return;
    if (!drag.active) {
      drag.active = true;
      draggingPath = drag.path;
      if (!selectedPaths.some((item) => pathsEqual(item.path, drag.path))) selectExplorerItem(drag.path, drag.isDir);
      suppressTreeClick = true;
    }
    dropTarget = destinationAt(event.clientX, event.clientY);
  }

  function finishTreePointer(event: PointerEvent) {
    const drag = treePointer;
    if (!drag || event.pointerId !== drag.id) return;
    window.removeEventListener("pointermove", trackTreePointer);
    window.removeEventListener("pointerup", finishTreePointer);
    window.removeEventListener("pointercancel", finishTreePointer);
    treePointer = null;
    const destination = drag.active ? destinationAt(event.clientX, event.clientY) : null;
    draggingPath = null;
    dropTarget = null;
    if (!drag.active) return;
    window.setTimeout(() => {
      suppressTreeClick = false;
    }, 0);
    void moveTreeItems(dragSources(drag.path), destination);
  }

  function swallowTreeClick(event: MouseEvent) {
    if (!suppressTreeClick) return;
    suppressTreeClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function dragSources(path: string): string[] {
    if (!selectedPaths.some((item) => pathsEqual(item.path, path))) return [path];
    return selectionRoots(selectedPaths).map((item) => item.path);
  }

  async function moveTreeItems(sources: string[], destinationDir: string | null) {
    dropTarget = null;
    if (!rootPath || !destinationDir || sources.length === 0) return;
    const movable = sources.filter((source) => {
      if (pathsEqual(source, destinationDir) || isInside(source, destinationDir)) return false;
      return !pathsEqual(source, joinPath(destinationDir, fileName(source)));
    });
    if (movable.length === 0) {
      report("Cannot move a folder into itself.", true);
      return;
    }
    let movedCount = 0;
    try {
      for (const source of movable) {
        const moved = await renamePath(source, joinPath(destinationDir, fileName(source)));
        retargetOpenPaths(source, moved);
        movedCount += 1;
      }
      invalidateFiles();
      void refreshProjectKind();
      await refreshTree(rootPath);
      await refreshGit();
      report(movedCount === 1 ? "Moved" : `Moved ${movedCount} items`, false);
    } catch (error) {
      if (movedCount > 0 && rootPath) {
        invalidateFiles();
        await refreshTree(rootPath);
        await refreshGit();
      }
      report(errorMessage(error), true);
    }
  }

  $effect(() => {
    const path = focusedPath;
    const tab = active;
    if (!tab || tab.path !== path || tab.imageUrl) {
      outlineSymbols = [];
      return;
    }
    const text = tab.content;
    const languageId = tab.languageId;
    outlineSymbols = outlineFromSource(text, languageId);
    const symbolProviders = symbolProvidersFor(languageId);
    const language = lspLanguage(languageId);
    let cancelled = false;
    if (symbolProviders.length > 0) {
      void Promise.all(symbolProviders.map((provider) => provider.provide(text))).then((groups) => {
        if (cancelled || focusedPath !== path) return;
        const symbols = groups.flat().map((symbol) => ({
          name: symbol.name,
          line: symbol.line,
          endLine: symbol.endLine ?? symbol.line,
          depth: 0,
          kind: symbol.kind,
        }));
        if (symbols.length > 0) outlineSymbols = symbols;
      });
    }
    if (!language) {
      return () => {
        cancelled = true;
      };
    }
    const timer = window.setTimeout(() => {
      void lspRequest(language, "textDocument/documentSymbol", {
        textDocument: { uri: pathToUri(path) },
      })
        .then((result) => {
          const remote = flattenSymbols(result);
          if (!cancelled && focusedPath === path && remote.length > 0) outlineSymbols = remote;
        })
        .catch(() => {});
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  });

  function destinationAt(x: number, y: number): string | null {
    if (!rootPath || sidebarMode !== "files" || !settings.showExplorer) return null;
    const element = document.elementFromPoint(x, y);
    if (!element?.closest("[data-explorer]")) return null;
    const item = element.closest<HTMLElement>("[data-drop-path]");
    const path = item?.dataset.dropPath;
    if (!path) return rootPath;
    if (item?.dataset.dropDir === "true") return path;
    return directoryName(path) || rootPath;
  }

  function cssPoint(position: { x: number; y: number }) {
    const scale = window.devicePixelRatio || 1;
    return { x: position.x / scale, y: position.y / scale };
  }

  let acceptingDrop = false;

  async function receiveDrop(sources: string[], destination: string) {
    if (!acceptingDrop) return;
    try {
      const result = await importDropped(sources, destination);
      if (result.paths.length > 0) {
        await refreshTree(destination);
        invalidateFiles();
        void refreshProjectKind();
        await refreshGit();
      }
      if (result.errors.length > 0) report(result.errors[0], true);
      else if (result.paths.length === 1) report("Added 1 item", false);
      else if (result.paths.length > 1) report(`Added ${result.paths.length} items`, false);
    } catch (error) {
      report(errorMessage(error), true);
    } finally {
      acceptingDrop = false;
    }
  }

  function takeDrop(sources: string[], destination: string | null) {
    dropTarget = null;
    if (!destination || sources.length === 0 || acceptingDrop) return;
    acceptingDrop = true;
    void receiveDrop(sources, destination);
  }

  async function checkForUpdate(force: boolean) {
    try {
      const offer = await updateCheck();
      updateOffer = offer;
      if (!offer) {
        updateBubble = false;
        if (force) report("Quark is up to date", false);
        return;
      }
      const hidden = localStorage.getItem(updateDismissKey) === offer.latest;
      updateBubble = force || !hidden;
    } catch (error) {
      if (force) report(errorMessage(error), true);
    }
  }

  function dismissUpdate() {
    if (updateOffer) localStorage.setItem(updateDismissKey, updateOffer.latest);
    updateBubble = false;
  }

  function startUpdate() {
    if (!updateOffer || updateBusy) return;
    updateBubble = false;
    if (updateOffer.manual) {
      updateManual = true;
      return;
    }
    updateError = "";
    updateProgress = { stage: "download", received: 0, total: 0, message: "Downloading" };
    updateDialog = true;
    updateBusy = true;
    void runUpdate();
  }

  async function runUpdate() {
    const unlisten = await listen<UpdateProgress>("update-progress", (event) => {
      updateProgress = event.payload;
    });
    try {
      await updateInstall();
    } catch (error) {
      if (updateProgress?.stage !== "restart") updateError = errorMessage(error);
    } finally {
      updateBusy = false;
      unlisten();
    }
  }

  function closeUpdate() {
    if (updateBusy && !updateError) return;
    updateDialog = false;
    updateManual = false;
    updateError = "";
  }

  onMount(() => {
    let detachClose: (() => void) | undefined;
    let pointerTarget: Element | null = null;
    const onPointer = (event: PointerEvent) => {
      pointerTarget = event.target instanceof Element ? event.target : null;
    };
    const scopedSelectAll = (event: KeyboardEvent) => {
      const commandKey = event.ctrlKey || event.metaKey;
      if (!commandKey || event.altKey || event.shiftKey || event.key.toLowerCase() !== "a") return false;
      const focused = document.activeElement;
      if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement || (focused instanceof HTMLElement && focused.isContentEditable)) {
        return false;
      }
      event.preventDefault();
      const region =
        (focused instanceof Element ? focused.closest("[data-selectable], .qe-hover, .qe-signature") : null) ??
        pointerTarget?.closest("[data-selectable], .qe-hover, .qe-signature");
      if (region && region.isConnected) {
        const range = document.createRange();
        range.selectNodeContents(region);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      return true;
    };
    const onKey = (event: KeyboardEvent) => {
      if (scopedSelectAll(event)) return;
      const chord = eventChord(event);
      if (!chord) return;
      const command = commandForChord(resolveBindings(settings.keybindings, extensionBindings), chord);
      if (!command || editorCommands.has(command)) return;
      event.preventDefault();
      event.stopPropagation();
      runWindowCommand(command);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    const stopDebugEvents: (() => void)[] = [];
    void Promise.all([
      listen<{ text: string }>("debug-output", (event) => {
        debugOutput = `${debugOutput}${event.payload.text}`.slice(-200_000);
      }),
      listen<{ path: string; line: number }>("debug-stopped", (event) => {
        void refreshDebugPause(event.payload.path, event.payload.line);
      }),
      listen("debug-terminated", () => {
        if (debugStatus !== "idle") report("Debugging finished", false);
        finishDebugging();
      }),
    ]).then((unlistens) => {
      if (dropListening) stopDebugEvents.push(...unlistens);
      else unlistens.forEach((unlisten) => unlisten());
    });
    let lastFocusRefresh = 0;
    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusRefresh < 5000) return;
      lastFocusRefresh = now;
      void refreshGit();
      if (rootPath) void refreshTree(rootPath);
    };
    window.addEventListener("focus", onFocus);
    let dropListening = true;
    let unlistenDrop: (() => void) | undefined;
    void getCurrentWindow()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "leave") {
          dropTarget = null;
          return;
        }
        const point = cssPoint(payload.position);
        const destination = destinationAt(point.x, point.y) ?? destinationAt(payload.position.x, payload.position.y);
        if (payload.type === "drop") {
          takeDrop(payload.paths, destination);
          return;
        }
        dropTarget = destination;
      })
      .then((unlisten) => {
        if (dropListening) unlistenDrop = unlisten;
        else unlisten();
      })
      .catch(() => {
        unlistenDrop = undefined;
      });
    const onWindowError = (event: ErrorEvent) => {
      event.preventDefault();
      report(event.message || "Unexpected error", true);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      event.preventDefault();
      const reason = event.reason;
      report(reason instanceof Error ? reason.message : String(reason ?? "Unexpected error"), true);
    };
    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onRejection);
    const stampTimer = window.setInterval(() => void pollStamps(), 2000);
    onLspDiagnostics((path, items) => {
      const known = tabs.find((tab) => pathKey(tab.path) === pathKey(path))?.path ?? path;
      diagnostics = { ...diagnostics, [pathKey(known)]: { path: known, items } };
    });
    void ensureLspEvents();
    void (async () => {
      try {
        await restoreSession();
      } finally {
        sessionReady = true;
        acceptSessionWrites = true;
        await revealWindow();
      }
      if (settings.showTerminal) terminalApi?.open();
      void checkForUpdate(false);
      try {
        detachClose = await getCurrentWindow().onCloseRequested(async (event) => {
          if (prompt || !tabs.some((tab) => tab.content !== tab.savedContent)) return;
          event.preventDefault();
          if (await settleDirty("Save changes before quitting?")) {
            await getCurrentWindow().destroy();
          }
        });
      } catch {
        detachClose = undefined;
      }
    })();
    return () => {
      dropListening = false;
      stopDebugEvents.forEach((unlisten) => unlisten());
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onRejection);
      window.clearInterval(stampTimer);
      for (const timer of changeTimers.values()) clearTimeout(timer);
      for (const timer of autoSaveTimers.values()) clearTimeout(timer);
      detachClose?.();
      unlistenDrop?.();
    };
  });
</script>

<svelte:window
  onpointerdown={(event) => {
    if (!treeMenu) return;
    const target = event.target;
    if (target instanceof Node && treeMenuEl?.contains(target)) return;
    treeMenu = null;
  }}
  onkeydown={(event) => {
    if (event.key === "Escape" && treeMenu) treeMenu = null;
  }}
/>

<div class="shell">
  <MenuBar
    canEdit={active !== null}
    canCreate={rootPath !== null}
    showExplorer={settings.showExplorer}
    showTerminal={settings.showTerminal}
    sidebarSide={settings.sidebarSide}
    commands={commands.map((command) => ({ id: command.id, title: command.title }))}
    recentFiles={recentFileItems}
    recentFolders={recentFolderItems}
    onNewFile={() => askCreate("file")}
    onNewFolder={() => askCreate("dir")}
    onOpenFolder={() => void openFolder()}
    onOpenFile={() => void openSingleFile()}
    onOpenRecentFile={(path) => void openRecentFile(path)}
    onOpenRecentFolder={(path) => void openWorkspace(path)}
    onSave={() => void saveActive()}
    onCloseTab={() => {
      if (activePath) void closeTab(activePath);
    }}
    onLocalHistory={() => void openHistory()}
    onEdit={(action) => void runEdit(action)}
    onFormat={() => void formatActive()}
    onToggleExplorer={() => updateSettings({ ...settings, showExplorer: !settings.showExplorer })}
    onToggleTerminal={() => updateSettings({ ...settings, showTerminal: !settings.showTerminal })}
    onToggleSidebarSide={() => updateSettings({ ...settings, sidebarSide: settings.sidebarSide === "right" ? "left" : "right" })}
    showMinimap={settings.minimap}
    onFindInFiles={() => (findOpen = true)}
    onShowChanges={() => void showChanges()}
    onToggleMinimap={() => updateSettings({ ...settings, minimap: !settings.minimap })}
    onCommandPalette={openPalette}
    onNewTerminal={newTerminal}
    onCloseTerminal={() => terminalApi?.closeActive()}
    onCommand={(id) => void runCommand(id)}
    onOpenSettings={() => (settingsOpen = true)}
    onOpenExtensions={() => void showExtensions()}
    hints={resolvedBindings}
    splitOpen={secondaryPath !== null}
    onSplit={toggleSplit}
    onOpenKeybindings={() => (keysOpen = true)}
    markdownPreview={markdownPreview}
    onToggleMarkdown={() => (markdownPreview = !markdownPreview)}
    scripts={packageScriptNames}
    onRunScript={(name) => void runPackageScript(name)}
    onCheckUpdates={() => void checkForUpdate(true)}
  />

  <div
    class="workspace"
    class:sidebar-right={settings.sidebarSide === "right"}
    class:explorer-hidden={!settings.showExplorer}
    style:--sidebar-width={`${settings.sidebarWidth}px`}
  >
    <nav class="rail" aria-label="Side bar views">
      {#each sideModes as mode (mode.id)}
        <button
          type="button"
          aria-pressed={settings.showExplorer && sidebarMode === mode.id}
          aria-label={mode.label}
          title={mode.label}
          onclick={() => chooseSideMode(mode.id)}
        >
          <mode.icon size={19} strokeWidth={1.75} />
          {#if mode.id === "changes" && gitChanges.length > 0}
            <span class="rail-badge">{gitChanges.length > 99 ? "99+" : gitChanges.length}</span>
          {/if}
        </button>
      {/each}
      <span class="rail-spacer"></span>
      <button type="button" aria-label="Settings" title="Settings" onclick={() => (settingsOpen = true)}>
        <SettingsIcon size={19} strokeWidth={1.75} />
      </button>
    </nav>

    {#if settings.showExplorer}
      <aside
        class="sidebar"
        class:drop-over={pathsEqual(dropTarget, rootPath)}
        class:tree-dragging={draggingPath !== null}
        data-explorer={sidebarMode === "files" && rootPath ? "true" : undefined}
        onpointerdown={startTreePointer}
        onclickcapture={swallowTreeClick}
        ondragover={(event) => {
          const moving = isTreeDrag(event.dataTransfer);
          if (!moving && !event.dataTransfer?.types.includes("Files")) return;
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = moving ? "move" : "copy";
          dropTarget = destinationAt(event.clientX, event.clientY);
        }}
        ondrop={(event) => {
          event.preventDefault();
          const moved = treeDragPath(event.dataTransfer);
          if (moved) {
            void moveTreeItems(dragSources(moved), destinationAt(event.clientX, event.clientY));
            return;
          }
          const paths = [...(event.dataTransfer?.files ?? [])]
            .map((file) => (file as File & { path?: string }).path)
            .filter((path): path is string => Boolean(path));
          takeDrop(paths, destinationAt(event.clientX, event.clientY));
        }}
        ondragleave={(event) => {
          const next = event.relatedTarget;
          if (!(next instanceof Node) || !event.currentTarget.contains(next)) dropTarget = null;
        }}
      >
        {#if sidebarMode === "files"}
          <div class="side-title">
            {#if rootPath}
              <button
                type="button"
                class="side-name"
                aria-expanded={!treeCollapsed}
                title={treeCollapsed ? "Show folder" : "Hide folder"}
                onclick={() => (treeCollapsed = !treeCollapsed)}
              >
                {#if treeCollapsed}
                  <ChevronRight size={14} />
                {:else}
                  <ChevronDown size={14} />
                {/if}
                <span>{fileName(rootPath)}</span>
              </button>
            {:else}
              <h2 class="side-heading"><span>Explorer</span></h2>
            {/if}
            <span class="side-actions">
              {#if rootPath}
                <button type="button" title="Close Folder" onclick={() => void closeFolder()}>
                  <X size={14} />
                </button>
              {/if}
              <button type="button" title="New File" disabled={!rootPath} onmousedown={(event) => event.preventDefault()} onclick={() => askCreate("file")}>
                <FilePlus size={14} />
              </button>
              <button type="button" title="New Folder" disabled={!rootPath} onmousedown={(event) => event.preventDefault()} onclick={() => askCreate("dir")}>
                <FolderPlus size={14} />
              </button>
            </span>
          </div>
        {:else}
          <div class="side-title">
            <h2 class="side-heading"><span>{sideModes.find((mode) => mode.id === sidebarMode)?.label}</span></h2>
          </div>
        {/if}
        <div class="tree-scroll">
          {#if sidebarMode === "changes"}
            <SourceControl
              repository={gitReady}
              folderOpen={rootPath !== null}
              changes={gitChanges}
              branch={gitBranch}
              branches={gitBranchNames}
              ahead={gitAhead}
              behind={gitBehind}
              upstream={gitUpstream}
              merging={gitMerging}
              log={gitLogEntries}
              stashes={gitStashes}
              output={gitOutput}
              notice={gitNotice}
              rejected={gitRejected}
              publishOffer={gitNotice === noUpstreamNotice}
              onOpen={(path) => void openFile(path)}
              onCompare={(path, mode) => void showFileDiff(path, mode)}
              onStage={(path) => void stageFile(path)}
              onUnstage={(path) => void unstageFile(path)}
              onDiscard={(path) => void discardFile(path)}
              onCommit={(message) => void commitChanges(message)}
              onCheckout={(name) => void checkoutBranch(name)}
              onPush={() => void transferGit("push")}
              onPull={() => void transferGit("pull")}
              onSync={() => void syncGit()}
              onFetch={() => void fetchGit()}
              onNewBranch={() => {
                nameError = "";
                nameRequest = { kind: "branch" };
              }}
              onDeleteBranch={(name) => void deleteBranch(name)}
              onMergeBranch={(name) => void mergeBranch(name)}
              onPublish={() => void publishBranch()}
              onAbort={() => void abortMerge()}
              onTakeSide={(path, side) => void takeSide(path, side)}
              onStash={() => void stashChanges()}
              onRestoreStash={(id) => void restoreStash(id)}
            />
          {:else if sidebarMode === "debug"}
            <DebugPanel
              status={debugStatus}
              frames={debugFrames}
              variables={debugLocals}
              selectedFrame={debugFrameId}
              onStart={() => void startDebugging()}
              onContinue={() => void continueDebugging()}
              onStop={() => void stopDebugging()}
              onPause={() => void pauseDebugging()}
              onStepOver={() => void stepDebugging("over")}
              onStepIn={() => void stepDebugging("in")}
              onStepOut={() => void stepDebugging("out")}
              onSelectFrame={(frame) => void showDebugFrame(frame)}
            />
          {:else if sidebarMode === "extensions"}
            <MarketplacePanel
              installed={installed.map((item) => ({ id: item.id, version: item.version }))}
              onInstall={installFromMarketplace}
              onRemove={removeFromMarketplace}
            />
          {:else if sidebarMode === "outline"}
            <Outline
              symbols={outlineSymbols}
              currentLine={caretLine}
              onOpen={(line) => {
                cursorLine = line;
                if (focusedPath) bump(focusedPath, "line");
              }}
            />
          {:else if rootPath && !treeCollapsed}
            <FileTree
              entries={rootEntries}
              {rootPath}
              activePath={focusedPath}
              {selectedPath}
              selectedPaths={selectedPaths.map((item) => item.path)}
              revision={treeRevision}
              gitStatus={gitFiles}
              creating={creatingEntry}
              createError={creatingEntry ? nameError : ""}
              renamingPath={nameRequest?.kind === "rename" ? nameRequest.path ?? null : null}
              renameError={nameRequest?.kind === "rename" ? nameError : ""}
              onOpen={(path) => void openFile(path)}
              onSelectDir={(path) => selectExplorerItem(path, true)}
              onToggleSelect={toggleExplorerItem}
              onContext={openTreeMenu}
              loadChildren={listDir}
              onCreate={(name) => void submitName(name)}
              onCancelCreate={() => {
                nameRequest = null;
                nameError = "";
              }}
              onRename={(name) => void submitTreeName(name)}
              onCancelRename={() => {
                nameRequest = null;
                nameError = "";
              }}
              {dropTarget}
              {draggingPath}
            />
          {:else if !rootPath}
            <div class="side-empty">
              <p>Open a folder to browse its files, see changes and search across it.</p>
              <button type="button" class="ui-button primary" onclick={() => void openFolder()}><FolderOpen size={14} /> Open Folder</button>
            </div>
          {/if}
        </div>
      </aside>
      <div
        class="splitter"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize explorer"
        onpointerdown={startSidebarResize}
      ></div>
    {/if}

    <section class="main">
      <div class="sheet editor-sheet">
      <TabBar
        tabs={tabs.map((tab) => ({
          path: tab.path,
          name: tab.name,
          dirty: tab.content !== tab.savedContent,
        }))}
        activePath={focusedPath}
        onSelect={selectTab}
        onClose={(path) => void closeTab(path)}
        onReorder={reorderTabs}
      />
      {#snippet editorChrome()}
        {#if stickyLines.length > 0 || editorCrumbs.length > 0}
          <div class="editor-meta">
            {#if stickyLines.length > 0}
              <div class="sticky-lines">
                {#each stickyLines as line, index (`${line.line}:${index}`)}
                  <button type="button" onclick={() => jumpToLine(line.line)}>{line.text}</button>
                {/each}
              </div>
            {/if}
            {#if editorCrumbs.length > 0}
              <nav class="crumbs" aria-label="Breadcrumbs">
                {#each editorCrumbs as crumb, index (`${crumb.line}:${crumb.name}:${index}`)}
                  {#if index > 0}<span class="crumb-sep"><ChevronRight size={12} /></span>{/if}
                  <button type="button" onclick={() => jumpToLine(crumb.line)}>{crumb.name}</button>
                {/each}
              </nav>
            {/if}
          </div>
        {/if}
      {/snippet}
      <div
        class="editor-wrap"
        class:split={secondaryTab !== null || markdownHtml !== ""}
      >
        {#if primaryTab?.imageUrl}
          <div class="pane">
            <div class="image-preview">
              <img src={primaryTab.imageUrl} alt={primaryTab.name} />
            </div>
          </div>
        {:else if primaryTab}
          <div class="pane">
            {#if focusedPane === "primary"}
              {@render editorChrome()}
            {/if}
            <EditorPane
              path={primaryTab.path}
              content={primaryTab.content}
              languageId={primaryTab.languageId}
              tokenizer={languageForPath(primaryTab.path)?.tokenizer ?? null}
              serverLanguage={lspLanguage(primaryTab.languageId)}
              bindings={resolvedBindings}
              blame={focusedPath === primaryTab.path ? blameText : ""}
              focused={focusedPane === "primary"}
              syncKey={primaryTab.revision}
              {cursor}
              cursorHead={primaryTab.cursor}
              scrollTop={primaryTab.scrollTop}
              {cursorLine}
              fontSize={settings.fontSize}
              fontFamily={settings.fontFamily}
              wordWrap={settings.wordWrap}
              tabSize={effectiveIndent.tabSize}
              useTabs={effectiveIndent.useTabs}
              minimap={settings.minimap}
              readOnly={primaryTab.readOnly}
              showWhitespace={settings.showWhitespace}
              showRuler={settings.showRuler}
              rulerColumn={settings.rulerColumn}
              theme={activeTheme}
              diagnostics={fileDiagnostics(primaryTab.path)}
              breakpointLines={breakpointLines(primaryTab.path)}
              stoppedLine={stoppedLineFor(primaryTab.path)}
              onToggleBreakpoint={(line) => toggleBreakpoint(primaryTab.path, line)}
              onchange={(value) => onEditorChange(primaryTab.path, value)}
              onSync={() => flushDocument(primaryTab.path)}
              formatLine={(line, previous) => formatTypedLine(primaryTab.languageId, line, previous)}
              onCursor={(head, scroll, line, column, first) => onEditorCursor(primaryTab.path, head, scroll, line, column, first)}
              onReady={(view) => bindView(primaryTab.path, view)}
              onFocus={() => (focusedPane = "primary")}
            />
          </div>
        {:else if sessionReady}
          <div class="welcome">
            <div class="welcome-card">
              <div class="welcome-hero">
                <QuarkMark size={56} />
                <div>
                  <h2>{rootPath ? fileName(rootPath) : "Quark"}</h2>
                  <p>{rootPath ? "Pick a file from the explorer, or jump straight to one." : "Open a folder or a file to start editing."}</p>
                </div>
              </div>
              <div class="welcome-actions">
                {#if rootPath}
                  <button type="button" class="welcome-open" onclick={() => void quickOpen()}>
                    <FileSearch size={18} />
                    <span class="welcome-open-copy">Go to file<small>Search files in {fileName(rootPath)}</small></span>
                    <kbd>{resolvedBindings["file.quickOpen"] ?? "Ctrl+P"}</kbd>
                  </button>
                {:else}
                  <button type="button" class="welcome-open" onclick={() => void openFolder()}>
                    <FolderOpen size={18} />
                    <span class="welcome-open-copy">Open folder<small>Browse and edit a project</small></span>
                  </button>
                {/if}
                <button type="button" class="welcome-open" onclick={() => void openSingleFile()}>
                  <File size={18} />
                  <span class="welcome-open-copy">Open file<small>Edit a single file</small></span>
                </button>
              </div>
              <div class="welcome-columns">
                <section>
                  <h3>Recent folders</h3>
                  {#if recentFolderItems.length === 0}
                    <p class="welcome-empty">Folders you open will show up here.</p>
                  {:else}
                    <ul>
                      {#each recentFolderItems as folder (folder.path)}
                        <li>
                          <button type="button" onclick={() => void openWorkspace(folder.path)}>
                            <FolderOpen size={15} />
                            <span class="welcome-copy">
                              <span>{folder.label}</span>
                              <span class="welcome-path">{folder.path}</span>
                            </span>
                          </button>
                        </li>
                      {/each}
                    </ul>
                  {/if}
                </section>
                <section>
                  <h3>Recent files</h3>
                  {#if recentFileItems.length === 0}
                    <p class="welcome-empty">Files you open will show up here.</p>
                  {:else}
                    <ul>
                      {#each recentFileItems as file (file.path)}
                        <li>
                          <button type="button" onclick={() => void openRecentFile(file.path)}>
                            <File size={15} />
                            <span class="welcome-copy">
                              <span>{file.label}</span>
                              <span class="welcome-path">{file.path}</span>
                            </span>
                          </button>
                        </li>
                      {/each}
                    </ul>
                  {/if}
                </section>
              </div>
              <div class="welcome-keys">
                <span><Command size={13} /> Command palette <kbd>{resolvedBindings["view.palette"] ?? "Ctrl+Shift+P"}</kbd></span>
              </div>
            </div>
          </div>
        {/if}
        {#if secondaryTab?.imageUrl}
          <div class="pane">
            <div class="image-preview">
              <img src={secondaryTab.imageUrl} alt={secondaryTab.name} />
            </div>
          </div>
        {:else if secondaryTab}
          <div class="pane">
            {#if focusedPane === "secondary"}
              {@render editorChrome()}
            {/if}
            <EditorPane
              path={secondaryTab.path}
              content={secondaryTab.content}
              languageId={secondaryTab.languageId}
              tokenizer={languageForPath(secondaryTab.path)?.tokenizer ?? null}
              serverLanguage={lspLanguage(secondaryTab.languageId)}
              bindings={resolvedBindings}
              blame={focusedPath === secondaryTab.path ? blameText : ""}
              focused={focusedPane === "secondary"}
              syncKey={secondaryTab.revision}
              {cursor}
              cursorHead={secondaryTab.cursor}
              scrollTop={secondaryTab.scrollTop}
              {cursorLine}
              fontSize={settings.fontSize}
              fontFamily={settings.fontFamily}
              wordWrap={settings.wordWrap}
              tabSize={effectiveIndent.tabSize}
              useTabs={effectiveIndent.useTabs}
              minimap={settings.minimap}
              readOnly={secondaryTab.readOnly}
              showWhitespace={settings.showWhitespace}
              showRuler={settings.showRuler}
              rulerColumn={settings.rulerColumn}
              theme={activeTheme}
              diagnostics={fileDiagnostics(secondaryTab.path)}
              breakpointLines={breakpointLines(secondaryTab.path)}
              stoppedLine={stoppedLineFor(secondaryTab.path)}
              onToggleBreakpoint={(line) => toggleBreakpoint(secondaryTab.path, line)}
              onchange={(value) => onEditorChange(secondaryTab.path, value)}
              onSync={() => flushDocument(secondaryTab.path)}
              formatLine={(line, previous) => formatTypedLine(secondaryTab.languageId, line, previous)}
              onCursor={(head, scroll, line, column, first) => onEditorCursor(secondaryTab.path, head, scroll, line, column, first)}
              onReady={(view) => bindView(secondaryTab.path, view)}
              onFocus={() => (focusedPane = "secondary")}
            />
          </div>
        {/if}
        {#if markdownHtml}
          <article class="markdown-preview" aria-label="Markdown preview" data-selectable>{@html markdownHtml}</article>
        {/if}
      </div>
      </div>
      {#if settings.showTerminal}
        <div
          class="splitter horizontal"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize terminal"
          onpointerdown={startTerminalResize}
        ></div>
      {/if}
      <div
        class="sheet terminal-pane"
        class:collapsed={!settings.showTerminal}
        style:height={settings.showTerminal ? `${settings.terminalHeight}px` : "0px"}
      >
        <div class="panel-head">
          <div class="bottom-tabs" role="tablist" aria-label="Panel">
            <button type="button" role="tab" aria-selected={bottomMode === "terminal"} onclick={() => (bottomMode = "terminal")}>
              <SquareTerminal size={14} /> Terminal
            </button>
            <button type="button" role="tab" aria-selected={bottomMode === "output"} onclick={() => (bottomMode = "output")}>
              <ScrollText size={14} /> Debug output
            </button>
          </div>
          <button
            type="button"
            class="icon-button"
            aria-label="Hide panel"
            title="Hide panel"
            onclick={() => updateSettings({ ...settings, showTerminal: false })}
          >
            <X size={14} />
          </button>
        </div>
        <div class="bottom-body">
          <div class:bottom-hidden={bottomMode !== "terminal"}>
            <TerminalPanel
              shell={settings.shell}
              cwd={rootPath}
              visible={settings.showTerminal && bottomMode === "terminal"}
              theme={activeTheme}
              fontFamily={settings.fontFamily}
              onReady={(api) => (terminalApi = api)}
              onError={(message) => report(message, true)}
              onOpenLocation={(path, line) => void openDebugLocation(path, line)}
            />
          </div>
          <div class:bottom-hidden={bottomMode !== "output"}>
            <DebugOutput text={debugOutput} onOpen={(path, line) => void openDebugLocation(path, line)} />
          </div>
        </div>
      </div>
    </section>
  </div>

  <footer class="status">
    {#if gitBranch}
      <button type="button" class="status-button" title="Source control" onclick={() => chooseSideMode("changes")}>
        <GitBranch size={13} /> {gitBranch}
      </button>
    {/if}
    <button type="button" class="problems" title="Problems" onclick={() => (problemsOpen = true)}>
      {#if !active || !serverFamily(active.languageId) || missingServers[serverFamily(active.languageId)!]}
        <CircleAlert size={13} /> No diagnostics
      {:else}
        {@const errors = activeDiagnostics.filter((item) => item.severity === 1).length}
        {@const warnings = activeDiagnostics.filter((item) => item.severity === 2).length}
        <span class="count" class:has-errors={errors > 0}><CircleX size={13} /> {errors}</span>
        <span class="count" class:has-warnings={warnings > 0}><TriangleAlert size={13} /> {warnings}</span>
      {/if}
    </button>
    <span class="path">{active?.path ?? rootPath ?? ""}</span>
    <span class="status-text" class:error={statusIsError}>{status}</span>
    {#if active && !active.imageUrl}
      <span class="status-item"><TextCursor size={13} /> Ln {caretLine}, Col {caretColumn}</span>
      <span class="status-item"><Pilcrow size={13} /> {lineEnding(active.content)}</span>
      <span class="status-item"><Type size={13} /> UTF-8</span>
      {#if active.readOnly}<span class="status-item"><Lock size={13} /> Read-only</span>{/if}
    {/if}
    {#if active}
      <span class="status-item lang">
        {#if active.imageUrl}<Image size={13} />{:else}<FileCode size={13} />{/if}
        {active.imageUrl ? "Image" : active.languageName}
      </span>
    {/if}
    {#if rootPath && (hasHtml || livePort)}
      <button
        type="button"
        class="live-button"
        class:live={livePort !== null}
        title={livePort ? `Stop the live server on port ${livePort}` : "Start a live server and open it in the browser"}
        onclick={() => void toggleLive()}
      >
        {#if !livePort}<Radio size={13} />{/if}
        {livePort ? `Live on ${livePort}` : "Go Live"}
      </button>
    {/if}
  </footer>
  {#if updateBubble && updateOffer && !updateDialog && !updateManual}
    <UpdateBubble version={updateOffer.latest} onUpdate={startUpdate} onDismiss={dismissUpdate} />
  {/if}
</div>

{#if updateDialog && updateOffer}
  <UpdateDialog version={updateOffer.latest} progress={updateProgress} error={updateError} onClose={closeUpdate} />
{/if}
{#if updateManual && updateOffer}
  <UpdateDialog version={updateOffer.latest} manual error="" onClose={closeUpdate} />
{/if}

{#if settingsOpen}
  <SettingsDialog
    {settings}
    themes={themeChoices}
    onChange={updateSettings}
    onClose={() => (settingsOpen = false)}
  />
{/if}

{#if extensionsOpen}
  <ExtensionsDialog
    extensions={installed}
    selectedId={selectedExtension}
    onSelect={(id) => (selectedExtension = id)}
    onAdd={() => void addExtension()}
    onInstallPackage={() => void installPackage()}
    onPermission={(id, permission, denied) => void changeExtensionPermission(id, permission, denied)}
    onToggle={(id, enabled) => {
      setExtensionEnabled(id, enabled);
      void refreshExtensions();
    }}
    onReload={() => void refreshExtensions()}
    onRemove={(id) => void removeExtension(id)}
    onOpenFolder={(id) => void openExtensionDir(id)}
    onClose={() => (extensionsOpen = false)}
  />
{/if}

{#if keysOpen}
  <KeybindingsDialog
    bindings={resolvedBindings}
    onChange={updateKeybinding}
    onClose={() => (keysOpen = false)}
  />
{/if}

{#if treeMenu}
  <div
    class="tree-menu"
    role="menu"
    bind:this={treeMenuEl}
    style:left={`${treeMenu.x}px`}
    style:top={`${treeMenu.y}px`}
  >
    <button type="button" role="menuitem" onclick={() => copyTreePath(treeMenu?.path ?? "")}><ClipboardCopy size={15} /> Copy Path</button>
    <button
      type="button"
      role="menuitem"
      onmousedown={(event) => event.preventDefault()}
      onclick={() => {
        const path = treeMenu?.path;
        treeMenu = null;
        if (path) askRename(path);
      }}
    ><PencilLine size={15} /> Rename</button>
    <button
      type="button"
      role="menuitem"
      onclick={() => {
        const path = treeMenu?.path;
        treeMenu = null;
        if (path) {
          nameError = "";
          nameRequest = { kind: "duplicate", path };
        }
      }}
    ><CopyPlus size={15} /> Duplicate</button>
    <div class="menu-separator" role="separator"></div>
    <button type="button" role="menuitem" class="danger" onclick={() => treeMenu && void deleteTreePath(treeMenu.path, treeMenu.isDir)}><Trash2 size={15} /> Delete</button>
  </div>
{/if}

{#if findOpen}
  <FindDialog
    onSearch={searchWorkspace}
    onPreview={replacePreview}
    onReplace={applyReplace}
    onOpen={(match) => void openAtLine(match)}
    onClose={() => (findOpen = false)}
  />
{/if}

{#if paletteOpen}
  <CommandPalette
    items={paletteItems}
    title={pickerTitle}
    placeholder={pickerPlaceholder}
    onQuery={(query) => pickerQuery?.(query)}
    onRun={(id) => {
      const item = paletteItems.find((entry) => entry.id === id);
      paletteOpen = false;
      pickerQuery = null;
      if (pickerTitle === "Command Palette") rememberCommand(id);
      void item?.run();
    }}
    onClose={() => {
      paletteOpen = false;
      pickerQuery = null;
    }}
  />
{/if}

{#if historyOpen}
  <HistoryDialog
    entries={historyEntries}
    onRestore={(id) => void restoreHistory(id)}
    onClose={() => (historyOpen = false)}
  />
{/if}

{#if nameRequest && (nameRequest.kind === "duplicate" || nameRequest.kind === "symbol" || nameRequest.kind === "local" || nameRequest.kind === "branch")}
  <NameDialog
    title={nameRequest.kind === "duplicate" ? "Duplicate" : nameRequest.kind === "branch" ? "New Branch" : "Rename Symbol"}
    initial={(nameRequest.kind === "symbol" || nameRequest.kind === "local")
      ? nameRequest.path ?? ""
      : nameRequest.kind === "branch"
        ? ""
        : nameRequest.path
          ? fileName(nameRequest.path)
          : ""}
    error={nameError}
    onSubmit={(name) => void submitTreeName(name)}
    onCancel={() => (nameRequest = null)}
  />
{/if}

{#if gitLogin}
  <CredentialDialog
    error={gitLogin.error}
    initialUsername={gitLogin.username}
    initialRemember={gitLogin.remember}
    onSubmit={(username, secret, remember) => finishGitLogin({ username, secret, remember })}
    onCancel={() => finishGitLogin(null)}
  />
{/if}

{#if diffView}
  <DiffView
    name={diffView.name}
    before={diffView.before}
    after={diffView.after}
    beforeLabel={diffView.beforeLabel}
    afterLabel={diffView.afterLabel}
    onClose={() => (diffView = null)}
  />
{/if}

{#if problemsOpen}
  <ProblemsDialog
    items={problemItems}
    onOpen={(path, line) => {
      problemsOpen = false;
      void openAtLine({ path, line, preview: "" });
    }}
    onClose={() => (problemsOpen = false)}
  />
{/if}

{#if reloadRequest}
  <ReloadDialog
    name={reloadRequest.name}
    onChoose={(choice) => {
      const current = reloadRequest;
      reloadRequest = null;
      current?.resolve(choice);
    }}
  />
{/if}

{#if prompt}
  <PromptDialog title="Unsaved changes" message={prompt.message} onChoose={chooseSave} />
{/if}
