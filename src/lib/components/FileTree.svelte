<script lang="ts">
  import type { DirEntry, GitStatus } from "$lib/api";
  import { pathsEqual } from "$lib/paths";
  import FileTreeNode from "./FileTreeNode.svelte";
  import TreeCreate from "./TreeCreate.svelte";

  let {
    entries,
    rootPath = null,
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
    entries: DirEntry[];
    rootPath?: string | null;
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
</script>

<ul class="tree">
  {#if creating && rootPath && pathsEqual(creating.parent, rootPath)}
    <TreeCreate kind={creating.kind} error={createError} onSubmit={onCreate} onCancel={onCancelCreate} />
  {/if}
  {#each entries as entry (entry.path)}
    <FileTreeNode
      {entry}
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
