<script lang="ts">
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Check from "@lucide/svelte/icons/check";
  import Clipboard from "@lucide/svelte/icons/clipboard";
  import Columns2 from "@lucide/svelte/icons/columns-2";
  import Command from "@lucide/svelte/icons/command";
  import Copy from "@lucide/svelte/icons/copy";
  import File from "@lucide/svelte/icons/file";
  import FilePlus from "@lucide/svelte/icons/file-plus";
  import FoldVertical from "@lucide/svelte/icons/fold-vertical";
  import FolderOpen from "@lucide/svelte/icons/folder-open";
  import FolderPlus from "@lucide/svelte/icons/folder-plus";
  import GitCompare from "@lucide/svelte/icons/git-compare";
  import Hash from "@lucide/svelte/icons/hash";
  import History from "@lucide/svelte/icons/history";
  import IndentIncrease from "@lucide/svelte/icons/indent-increase";
  import IndentDecrease from "@lucide/svelte/icons/indent-decrease";
  import Keyboard from "@lucide/svelte/icons/keyboard";
  import Map from "@lucide/svelte/icons/map";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import PanelLeft from "@lucide/svelte/icons/panel-left";
  import Play from "@lucide/svelte/icons/play";
  import Puzzle from "@lucide/svelte/icons/puzzle";
  import Redo from "@lucide/svelte/icons/redo";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Replace from "@lucide/svelte/icons/replace";
  import Save from "@lucide/svelte/icons/save";
  import Scissors from "@lucide/svelte/icons/scissors";
  import Search from "@lucide/svelte/icons/search";
  import Settings from "@lucide/svelte/icons/settings";
  import SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import TextAlignStart from "@lucide/svelte/icons/text-align-start";
  import TextSelect from "@lucide/svelte/icons/text-select";
  import UnfoldVertical from "@lucide/svelte/icons/unfold-vertical";
  import Undo from "@lucide/svelte/icons/undo";
  import X from "@lucide/svelte/icons/x";
  import PanelBottom from "@lucide/svelte/icons/panel-bottom";
  import PanelRight from "@lucide/svelte/icons/panel-right";
  import QuarkMark from "./QuarkMark.svelte";
  import type { EditorAction } from "$lib/editor/commands";

  type CommandItem = { id: string; title: string };
  type RecentItem = { path: string; label: string };

  let {
    canEdit,
    canCreate,
    showExplorer,
    showTerminal,
    sidebarSide,
    commands,
    recentFiles,
    recentFolders,
    onNewFile,
    onNewFolder,
    onOpenFolder,
    onOpenFile,
    onOpenRecentFile,
    onOpenRecentFolder,
    onSave,
    onCloseTab,
    onLocalHistory,
    onEdit,
    onFormat,
    onToggleExplorer,
    onToggleTerminal,
    onToggleSidebarSide,
    showMinimap,
    onFindInFiles,
    onShowChanges,
    onToggleMinimap,
    onCommandPalette,
    onNewTerminal,
    onCloseTerminal,
    onCommand,
    onOpenSettings,
    onOpenExtensions,
    hints,
    splitOpen,
    onSplit,
    onOpenKeybindings,
    markdownPreview,
    onToggleMarkdown,
    scripts,
    onRunScript,
    onCheckUpdates,
  }: {
    canEdit: boolean;
    canCreate: boolean;
    showExplorer: boolean;
    showTerminal: boolean;
    sidebarSide: "left" | "right";
    commands: CommandItem[];
    recentFiles: RecentItem[];
    recentFolders: RecentItem[];
    onNewFile: () => void;
    onNewFolder: () => void;
    onOpenFolder: () => void;
    onOpenFile: () => void;
    onOpenRecentFile: (path: string) => void;
    onOpenRecentFolder: (path: string) => void;
    onSave: () => void;
    onCloseTab: () => void;
    onLocalHistory: () => void;
    onEdit: (action: EditorAction) => void;
    onFormat: () => void;
    onToggleExplorer: () => void;
    onToggleTerminal: () => void;
    onToggleSidebarSide: () => void;
    showMinimap: boolean;
    onFindInFiles: () => void;
    onShowChanges: () => void;
    onToggleMinimap: () => void;
    onCommandPalette: () => void;
    onNewTerminal: () => void;
    onCloseTerminal: () => void;
    onCommand: (id: string) => void;
    onOpenSettings: () => void;
    onOpenExtensions: () => void;
    hints: Record<string, string>;
    splitOpen: boolean;
    onSplit: () => void;
    onOpenKeybindings: () => void;
    markdownPreview: boolean;
    onToggleMarkdown: () => void;
    scripts: string[];
    onRunScript: (name: string) => void;
    onCheckUpdates: () => void;
  } = $props();

  function hint(command: string, fallback: string) {
    return (hints[command] ?? fallback).replace(/Arrow/g, "");
  }

  let openMenu = $state<string | null>(null);
  let bar: HTMLElement | undefined;

  function toggle(id: string) {
    openMenu = openMenu === id ? null : id;
  }

  function hover(id: string) {
    if (openMenu !== null && openMenu !== id) openMenu = id;
  }

  function choose(action: () => void) {
    openMenu = null;
    action();
  }

  function edit(action: EditorAction) {
    choose(() => onEdit(action));
  }

  function onWindowPointerDown(event: PointerEvent) {
    const target = event.target;
    if (!(target instanceof Node) || !bar?.contains(target)) openMenu = null;
  }
</script>

<svelte:window onpointerdown={onWindowPointerDown} />

<nav class="menubar" bind:this={bar} aria-label="Main">
  <span class="brand" title="Quark"><QuarkMark size={18} /></span>
  <div class="menu-root">
    <button type="button" class="menu-label" aria-expanded={openMenu === "file"} onclick={() => toggle("file")} onpointerenter={() => hover("file")}>
      File
    </button>
    {#if openMenu === "file"}
      <div class="menu-list" role="menu">
        <button type="button" role="menuitem" disabled={!canCreate} onclick={() => choose(onNewFile)}>
          <FilePlus size={15} /> New File
        </button>
        <button type="button" role="menuitem" disabled={!canCreate} onclick={() => choose(onNewFolder)}>
          <FolderPlus size={15} /> New Folder
        </button>
        <button type="button" role="menuitem" onclick={() => choose(onOpenFolder)}>
          <FolderOpen size={15} /> Open Folder
        </button>
        <button type="button" role="menuitem" onclick={() => choose(onOpenFile)}>
          <File size={15} /> Open File
        </button>
        <div class="menu-separator"></div>
        <div class="menu-heading">Open Recent</div>
        {#if recentFiles.length === 0 && recentFolders.length === 0}
          <button type="button" role="menuitem" disabled>Nothing recent</button>
        {/if}
        {#each recentFiles as item (item.path)}
          <button type="button" role="menuitem" title={item.path} onclick={() => choose(() => onOpenRecentFile(item.path))}>
            <File size={15} /> {item.label}
          </button>
        {/each}
        {#each recentFolders as item (item.path)}
          <button type="button" role="menuitem" title={item.path} onclick={() => choose(() => onOpenRecentFolder(item.path))}>
            <FolderOpen size={15} /> {item.label}
          </button>
        {/each}
        <div class="menu-separator"></div>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => choose(onSave)}>
          <Save size={15} /> Save <span class="menu-hint">{hint("file.save", "Ctrl+S")}</span>
        </button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => choose(onLocalHistory)}>
          <History size={15} /> Local History
        </button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => choose(onCloseTab)}>
          <X size={15} /> Close Tab
        </button>
      </div>
    {/if}
  </div>

  <div class="menu-root">
    <button type="button" class="menu-label" aria-expanded={openMenu === "edit"} onclick={() => toggle("edit")} onpointerenter={() => hover("edit")}>
      Edit
    </button>
    {#if openMenu === "edit"}
      <div class="menu-list" role="menu">
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("undo")}><Undo size={15} /> Undo</button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("redo")}><Redo size={15} /> Redo</button>
        <div class="menu-separator"></div>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("cut")}><Scissors size={15} /> Cut</button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("copy")}><Copy size={15} /> Copy</button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("paste")}><Clipboard size={15} /> Paste</button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("selectAll")}><TextSelect size={15} /> Select All</button>
        <div class="menu-separator"></div>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("find")}><Search size={15} /> Find <span class="menu-hint">{hint("edit.find", "Ctrl+F")}</span></button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("replace")}><Replace size={15} /> Replace <span class="menu-hint">{hint("edit.replace", "Ctrl+H")}</span></button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("findNext")}><ArrowDown size={15} /> Find Next <span class="menu-hint">{hint("edit.findNext", "F3")}</span></button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("findPrevious")}><ArrowUp size={15} /> Find Previous <span class="menu-hint">{hint("edit.findPrevious", "Shift+F3")}</span></button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("gotoLine")}><Hash size={15} /> Go to Line <span class="menu-hint">{hint("edit.goto", "Ctrl+G")}</span></button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => choose(onFormat)}>
          <TextAlignStart size={15} /> Format Document <span class="menu-hint">{hint("edit.format", "Shift+Alt+F")}</span>
        </button>
        <div class="menu-separator"></div>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("comment")}><MessageSquare size={15} /> Toggle Comment <span class="menu-hint">{hint("edit.comment", "Ctrl+/")}</span></button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("duplicate")}><Copy size={15} /> Duplicate Line</button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("moveUp")}><ArrowUp size={15} /> Move Line Up <span class="menu-hint">{hint("edit.moveUp", "Alt+ArrowUp")}</span></button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("moveDown")}><ArrowDown size={15} /> Move Line Down <span class="menu-hint">{hint("edit.moveDown", "Alt+ArrowDown")}</span></button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("fold")}><FoldVertical size={15} /> Fold</button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("unfold")}><UnfoldVertical size={15} /> Unfold</button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("foldAll")}><FoldVertical size={15} /> Fold All</button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("unfoldAll")}><UnfoldVertical size={15} /> Unfold All</button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("indent")}><IndentIncrease size={15} /> Indent</button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => edit("outdent")}><IndentDecrease size={15} /> Outdent</button>
        <div class="menu-separator"></div>
        <div class="menu-heading">Preferences</div>
        <button type="button" role="menuitem" onclick={() => choose(onOpenSettings)}>
          <Settings size={15} /> Settings
        </button>
        <button type="button" role="menuitem" onclick={() => choose(onOpenKeybindings)}>
          <Keyboard size={15} /> Keyboard Shortcuts
        </button>
        <button type="button" role="menuitem" onclick={() => choose(onOpenExtensions)}>
          <Puzzle size={15} /> Extensions
        </button>
      </div>
    {/if}
  </div>

  <div class="menu-root">
    <button type="button" class="menu-label" aria-expanded={openMenu === "view"} onclick={() => toggle("view")} onpointerenter={() => hover("view")}>
      View
    </button>
    {#if openMenu === "view"}
      <div class="menu-list" role="menu">
        <button type="button" role="menuitemcheckbox" aria-checked={showExplorer} onclick={() => choose(onToggleExplorer)}>
          <PanelLeft size={15} /> Explorer
          {#if showExplorer}<Check size={14} />{/if}
        </button>
        <button type="button" role="menuitemcheckbox" aria-checked={showTerminal} onclick={() => choose(onToggleTerminal)}>
          <SquareTerminal size={15} /> Terminal
          {#if showTerminal}<Check size={14} />{/if}
        </button>
        <button type="button" role="menuitemcheckbox" aria-checked={sidebarSide === "right"} onclick={() => choose(onToggleSidebarSide)}>
          <PanelLeft size={15} /> Side Bar on the Right
          {#if sidebarSide === "right"}<Check size={14} />{/if}
        </button>
        <button type="button" role="menuitem" disabled={!canCreate} onclick={() => choose(onFindInFiles)}>
          <Search size={15} /> Find in Files
        </button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => choose(onShowChanges)}>
          <GitCompare size={15} /> Show Changes
        </button>
        <button type="button" role="menuitemcheckbox" aria-checked={showMinimap} onclick={() => choose(onToggleMinimap)}>
          <Map size={15} /> Minimap
          {#if showMinimap}<Check size={14} />{/if}
        </button>
        <button type="button" role="menuitemcheckbox" aria-checked={markdownPreview} onclick={() => choose(onToggleMarkdown)}>
          <File size={15} /> Markdown Preview
          {#if markdownPreview}<Check size={14} />{/if}
        </button>
        <button type="button" role="menuitem" disabled={!canEdit} onclick={() => choose(onSplit)}>
          <Columns2 size={15} /> {splitOpen ? "Close Split" : "Split Editor"}
        </button>
        <button type="button" role="menuitem" onclick={() => choose(onCommandPalette)}>
          <Command size={15} /> Command Palette <span class="menu-hint">{hint("view.palette", "Ctrl+Shift+P")}</span>
        </button>
        {#if commands.length > 0}
          <div class="menu-separator"></div>
          {#each commands as command (command.id)}
            <button type="button" role="menuitem" onclick={() => choose(() => onCommand(command.id))}>
              <Puzzle size={15} /> {command.title}
              {#if hints[command.id]}<span class="menu-hint">{hints[command.id]}</span>{/if}
            </button>
          {/each}
        {/if}
      </div>
    {/if}
  </div>

  <div class="menu-root">
    <button type="button" class="menu-label" aria-expanded={openMenu === "terminal"} onclick={() => toggle("terminal")} onpointerenter={() => hover("terminal")}>
      Terminal
    </button>
    {#if openMenu === "terminal"}
      <div class="menu-list" role="menu">
        <button type="button" role="menuitem" onclick={() => choose(onNewTerminal)}>
          <SquareTerminal size={15} /> New Terminal
        </button>
        <button type="button" role="menuitem" onclick={() => choose(onCloseTerminal)}>
          <X size={15} /> Close Terminal
        </button>
        {#if scripts.length > 0}
          <div class="menu-separator"></div>
          {#each scripts as name (name)}
            <button type="button" role="menuitem" onclick={() => choose(() => onRunScript(name))}>
              <Play size={15} /> {name}
            </button>
          {/each}
        {/if}
      </div>
    {/if}
  </div>

  <div class="menu-root">
    <button type="button" class="menu-label" aria-expanded={openMenu === "help"} onclick={() => toggle("help")} onpointerenter={() => hover("help")}>
      Help
    </button>
    {#if openMenu === "help"}
      <div class="menu-list" role="menu">
        <button type="button" role="menuitem" onclick={() => choose(onCheckUpdates)}>
          <RefreshCw size={15} /> Check for Updates
        </button>
      </div>
    {/if}
  </div>

  <button type="button" class="search" title="Command Palette" onclick={() => choose(onCommandPalette)}>
    <Search size={14} />
    <span class="search-text">Search commands</span>
    <kbd>{hint("view.palette", "Ctrl+Shift+P")}</kbd>
  </button>

  <div class="tools">
    <button
      type="button"
      class="tool"
      aria-pressed={showExplorer}
      title={showExplorer ? "Hide side bar" : "Show side bar"}
      onclick={() => choose(onToggleExplorer)}
    >
      {#if sidebarSide === "right"}<PanelRight size={16} />{:else}<PanelLeft size={16} />{/if}
    </button>
    <button
      type="button"
      class="tool"
      aria-pressed={showTerminal}
      title={showTerminal ? "Hide panel" : "Show panel"}
      onclick={() => choose(onToggleTerminal)}
    >
      <PanelBottom size={16} />
    </button>
    <button type="button" class="tool" aria-pressed={splitOpen} title={splitOpen ? "Close split" : "Split editor"} disabled={!canEdit && !splitOpen} onclick={() => choose(onSplit)}>
      <Columns2 size={16} />
    </button>
  </div>
</nav>

<style>
  .menubar {
    position: relative;
    display: flex;
    align-items: center;
    gap: 1px;
    height: 40px;
    padding: 0 8px 0 14px;
    background: var(--panel);
    color: var(--fg);
  }

  .brand {
    display: grid;
    place-items: center;
    margin-right: 10px;
    color: var(--text);
  }

  .menu-root {
    position: relative;
    display: flex;
    align-items: center;
  }

  .menu-label,
  .menu-list button {
    border: 0;
    background: transparent;
    color: var(--fg);
    cursor: pointer;
  }

  .menu-label {
    height: 26px;
    padding: 0 9px;
    border-radius: var(--radius-sm);
    color: var(--muted);
  }

  .menu-label:hover,
  .menu-label[aria-expanded="true"] {
    background: var(--hover);
    color: var(--text);
  }

  .menu-list {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    min-width: 252px;
    max-height: min(70vh, 560px);
    overflow: auto;
    padding: 5px;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
    animation: pop-in 120ms ease-out;
  }

  .menu-list button {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 28px;
    padding: 0 8px;
    border-radius: var(--radius-sm);
    text-align: left;
    white-space: nowrap;
  }

  .menu-list button :global(svg) {
    flex: none;
    color: var(--muted);
  }

  .menu-list button:hover:not(:disabled) {
    background: var(--accent-soft);
    color: var(--text);
  }

  .menu-list button:hover:not(:disabled) :global(svg) {
    color: var(--accent);
  }

  .menu-hint {
    margin-left: auto;
    padding-left: 24px;
    color: var(--muted);
    font-size: 11.5px;
  }

  .menu-list button:disabled {
    opacity: 0.42;
    cursor: default;
  }

  .menu-separator {
    height: 1px;
    margin: 5px 6px;
    background: var(--line);
  }

  .menu-heading {
    padding: 6px 8px 3px;
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 600;
  }

  .search {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    display: flex;
    align-items: center;
    gap: 8px;
    width: min(420px, 36vw);
    height: 28px;
    padding: 0 6px 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--editor-bg);
    color: var(--muted);
    font: inherit;
    cursor: pointer;
  }

  .search:hover {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
    color: var(--fg);
  }

  .search-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  kbd {
    padding: 2px 6px;
    border-radius: 5px;
    background: var(--hover);
    color: var(--muted);
    font: inherit;
    font-size: 11px;
  }

  .tools {
    display: flex;
    gap: 2px;
    margin-left: auto;
  }

  .tool {
    display: grid;
    place-items: center;
    width: 30px;
    height: 28px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }

  .tool:hover:not(:disabled) {
    background: var(--hover);
    color: var(--text);
  }

  .tool[aria-pressed="true"] {
    color: var(--fg);
  }

  .tool:disabled {
    opacity: 0.4;
    cursor: default;
  }

  @media (max-width: 860px) {
    .search {
      display: none;
    }
  }
</style>
