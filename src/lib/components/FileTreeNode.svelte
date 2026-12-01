<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Folder from "@lucide/svelte/icons/folder";
  import FolderOpen from "@lucide/svelte/icons/folder-open";
  import { errorMessage, type DirEntry, type GitStatus } from "$lib/api";
  import { pathsEqual } from "$lib/paths";
  import FileTreeNode from "./FileTreeNode.svelte";
  import FileTypeIcon from "./FileTypeIcon.svelte";
  import TreeCreate from "./TreeCreate.svelte";
  import TreeRename from "./TreeRename.svelte";

  let {
    entry,
    activePath,
    selectedPath,
    selectedPaths = [],
    revision,
    gitStatus = {},
    creating = null,
    createError = "",
    renamingPath = null,
    renameError = "",
    onOpen,
    onSelectDir,
    onToggleSelect,
    onContext,
    loadChildren,
    onCreate,
    onCancelCreate,
    onRename,
    onCancelRename,
    dropTarget = null,
    draggingPath = null,
  }: {
    entry: DirEntry;
    activePath: string | null;
    selectedPath: string | null;
    selectedPaths?: string[];
    revision: number;
    gitStatus?: Record<string, GitStatus>;
    creating?: { parent: string; kind: "file" | "dir" } | null;
    createError?: string;
    renamingPath?: string | null;
    renameError?: string;
    onOpen: (path: string) => void;
    onSelectDir: (path: string) => void;
    onToggleSelect: (path: string, isDir: boolean) => void;
    onContext: (path: string, isDir: boolean, x: number, y: number) => void;
    loadChildren: (path: string) => Promise<DirEntry[]>;
    onCreate: (name: string) => void;
    onCancelCreate: () => void;
    onRename: (name: string) => void;
    onCancelRename: () => void;
    dropTarget?: string | null;
    draggingPath?: string | null;
  } = $props();

  function contextMenu(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    onContext(entry.path, entry.isDir, event.clientX, event.clientY);
  }

  let open = $state(false);
  let children = $state<DirEntry[] | null>(null);
  let loading = $state(false);
  let error = $state<string | null>(null);
  let loadedRevision = $state<number | null>(null);

  function gitClass(path: string): GitStatus | undefined {
    return gitStatus[path.replace(/\\/g, "/").toLowerCase()];
  }

  function rowSelected(path: string) {
    if (selectedPaths.some((item) => pathsEqual(item, path))) return true;
    return selectedPaths.length === 0 && pathsEqual(selectedPath, path);
  }

  function rowDragging(path: string) {
    if (!draggingPath) return false;
    if (pathsEqual(draggingPath, path)) return true;
    return rowSelected(path) && rowSelected(draggingPath);
  }

  function pick(event: MouseEvent, isDir: boolean) {
    if (event.ctrlKey) onToggleSelect(entry.path, isDir);
    else if (isDir) {
      onSelectDir(entry.path);
      void toggle();
    } else onOpen(entry.path);
  }

  async function reload(quiet = false) {
    if (!quiet) loading = true;
    error = null;
    try {
      children = await loadChildren(entry.path);
    } catch (caught) {
      error = errorMessage(caught);
    } finally {
      loading = false;
    }
  }

  async function toggle() {
    open = !open;
    if (!open || children !== null) return;
    await reload();
  }

  $effect(() => {
    if (loadedRevision === revision) return;
    const shouldReload = loadedRevision !== null && entry.isDir && children !== null;
    loadedRevision = revision;
    if (shouldReload) void reload(true);
  });

  let requestedParent = "";

  $effect(() => {
    if (!entry.isDir || !creating || !pathsEqual(creating.parent, entry.path)) return;
    if (!open) open = true;
    if (children !== null || loading || requestedParent === entry.path) return;
    requestedParent = entry.path;
    void reload();
  });
</script>

<li>
  {#if pathsEqual(renamingPath, entry.path)}
    <TreeRename
      initial={entry.name}
      selectStem={!entry.isDir}
      isDir={entry.isDir}
      error={renameError}
      onSubmit={onRename}
      onCancel={onCancelRename}
    >
      {#snippet leading()}
        {#if entry.isDir}
          <span class="twist">
            {#if open}
              <ChevronDown size={14} />
            {:else}
              <ChevronRight size={14} />
            {/if}
          </span>
          <span class="icon">
            {#if open}
              <FolderOpen size={15} />
            {:else}
              <Folder size={15} />
            {/if}
          </span>
        {:else}
          <span class="twist"></span>
          <span class="icon"><FileTypeIcon name={entry.name} /></span>
        {/if}
      {/snippet}
    </TreeRename>
  {:else if entry.isDir}
    <button
      type="button"
      class="tree-item dir"
      class:picked={rowSelected(entry.path)}
      class:drop-over={pathsEqual(dropTarget, entry.path)}
      class:dragging={rowDragging(entry.path)}
      data-drop-path={entry.path}
      data-drop-dir="true"
      oncontextmenu={contextMenu}
      onclick={(event) => pick(event, true)}
    >
      <span class="twist">
        {#if open}
          <ChevronDown size={14} />
        {:else}
          <ChevronRight size={14} />
        {/if}
      </span>
      <span class="icon">
        {#if open}
          <FolderOpen size={15} />
        {:else}
          <Folder size={15} />
        {/if}
      </span>
      <span class="label" class:git-modified={gitClass(entry.path) === "modified"} class:git-added={gitClass(entry.path) === "added"} class:git-untracked={gitClass(entry.path) === "untracked"} class:git-conflict={gitClass(entry.path) === "conflict"}>{entry.name}</span>
    </button>
  {:else}
    <button
      type="button"
      class="tree-item"
      class:active={entry.path === activePath}
      class:picked={rowSelected(entry.path)}
      class:dragging={rowDragging(entry.path)}
      data-drop-path={entry.path}
      data-drop-dir="false"
      oncontextmenu={contextMenu}
      onclick={(event) => pick(event, false)}
    >
      <span class="twist"></span>
      <span class="icon"><FileTypeIcon name={entry.name} /></span>
      <span class="label" class:git-modified={gitClass(entry.path) === "modified"} class:git-added={gitClass(entry.path) === "added"} class:git-untracked={gitClass(entry.path) === "untracked"} class:git-conflict={gitClass(entry.path) === "conflict"}>{entry.name}</span>
    </button>
  {/if}
  {#if entry.isDir && open}
    {#if (creating && pathsEqual(creating.parent, entry.path)) || (children && children.length > 0)}
      <ul>
        {#if creating && pathsEqual(creating.parent, entry.path)}
          <TreeCreate kind={creating.kind} error={createError} onSubmit={onCreate} onCancel={onCancelCreate} />
        {/if}
        {#each children ?? [] as child (child.path)}
          <FileTreeNode
            entry={child}
            {activePath}
            {selectedPath}
            {selectedPaths}
            {revision}
            {gitStatus}
            {creating}
            {createError}
            {renamingPath}
            {renameError}
            {onOpen}
            {onSelectDir}
            {onToggleSelect}
            {onContext}
            {loadChildren}
            {onCreate}
            {onCancelCreate}
            {onRename}
            {onCancelRename}
            {dropTarget}
            {draggingPath}
          />
        {/each}
      </ul>
    {/if}
    {#if loading}
      <div class="tree-meta">Loading…</div>
    {:else if error}
      <div class="tree-meta error">{error}</div>
    {:else if children && children.length === 0 && !(creating && pathsEqual(creating.parent, entry.path))}
      <div class="tree-meta">Empty</div>
    {/if}
  {/if}
</li>
