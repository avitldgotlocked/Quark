<script lang="ts">
  import Archive from "@lucide/svelte/icons/archive";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Download from "@lucide/svelte/icons/download";
  import GitBranch from "@lucide/svelte/icons/git-branch";
  import GitCompare from "@lucide/svelte/icons/git-compare";
  import GitMerge from "@lucide/svelte/icons/git-merge";
  import Minus from "@lucide/svelte/icons/minus";
  import Plus from "@lucide/svelte/icons/plus";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import type { GitChange, GitLogEntry, GitStash } from "$lib/api";

  let {
    repository = false,
    folderOpen = false,
    changes,
    branch = "",
    branches = [],
    ahead = 0,
    behind = 0,
    upstream = false,
    merging = false,
    log = [],
    stashes = [],
    output = "",
    notice = "",
    rejected = false,
    publishOffer = false,
    message = "",
    onOpen,
    onCompare,
    onStage,
    onUnstage,
    onDiscard,
    onCommit,
    onCheckout,
    onPush,
    onPull,
    onSync,
    onFetch,
    onNewBranch,
    onDeleteBranch,
    onMergeBranch,
    onPublish,
    onAbort,
    onTakeSide,
    onStash,
    onRestoreStash,
  }: {
    repository?: boolean;
    folderOpen?: boolean;
    changes: GitChange[];
    branch?: string;
    branches?: string[];
    ahead?: number;
    behind?: number;
    upstream?: boolean;
    merging?: boolean;
    log?: GitLogEntry[];
    stashes?: GitStash[];
    output?: string;
    notice?: string;
    rejected?: boolean;
    publishOffer?: boolean;
    message?: string;
    onOpen: (path: string) => void;
    onCompare: (path: string, mode: "staged" | "unstaged" | "untracked") => void;
    onStage: (path: string) => void;
    onUnstage: (path: string) => void;
    onDiscard: (path: string) => void;
    onCommit: (message: string) => void | Promise<void>;
    onCheckout: (name: string) => void;
    onPush: () => void;
    onPull: () => void;
    onSync: () => void;
    onFetch: () => void;
    onNewBranch: () => void;
    onDeleteBranch: (name: string) => void;
    onMergeBranch: (name: string) => void;
    onPublish: () => void;
    onAbort: () => void;
    onTakeSide: (path: string, side: "ours" | "theirs") => void;
    onStash: () => void;
    onRestoreStash: (id: string) => void;
  } = $props();

  let commitMessage = $state("");
  let menuOpen = $state(false);
  let menuRoot = $state<HTMLDivElement | null>(null);
  let conflicts = $derived(changes.filter((change) => change.status === "conflict"));
  let staged = $derived(changes.filter((change) => change.staged && change.status !== "conflict"));
  let unstaged = $derived(
    changes.filter((change) => change.unstaged && change.status !== "untracked" && change.status !== "conflict"),
  );
  let untracked = $derived(changes.filter((change) => change.status === "untracked"));
  let canCommit = $derived(
    repository && (merging ? conflicts.length === 0 : commitMessage.trim().length > 0 && staged.length > 0),
  );

  $effect(() => {
    if (!repository) commitMessage = "";
  });

  $effect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && menuRoot?.contains(target)) return;
      menuOpen = false;
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  });

  function name(path: string) {
    const parts = path.split(/[/\\]/).filter(Boolean);
    return parts[parts.length - 1] ?? path;
  }

  function mark(change: GitChange) {
    if (change.status === "conflict") return "C";
    if (change.status === "untracked") return "U";
    if (change.status === "added") return "A";
    return "M";
  }

  async function submit() {
    if (!canCommit) return;
    const text = commitMessage.trim();
    try {
      await onCommit(text);
      commitMessage = "";
    } catch {
      return;
    }
  }
</script>

<div class="scm">
  {#if !repository}
    <p class="scm-empty">{folderOpen ? "This folder is not a Git repository." : "Open a folder to use Git."}</p>
  {:else}
    <div class="branch-row">
      <div class="branch-menu" bind:this={menuRoot}>
        <button
          type="button"
          class="branch-current"
          aria-label="Branch"
          aria-expanded={menuOpen}
          onclick={() => (menuOpen = !menuOpen)}
        >
          <GitBranch size={14} />
          <span class="branch-name">{branch || "HEAD"}</span>
          {#if upstream}
            <span class="counts" title="{ahead} ahead, {behind} behind">
              <ArrowUp size={11} />{ahead}
              <ArrowDown size={11} />{behind}
            </span>
          {/if}
          <ChevronDown size={12} />
        </button>
        {#if menuOpen}
          <div class="branch-list" role="menu">
            {#each branches as item (item)}
              <div class="branch-item" class:active={item === branch}>
                <button
                  type="button"
                  class="branch-pick"
                  role="menuitem"
                  onclick={() => {
                    menuOpen = false;
                    if (item !== branch) onCheckout(item);
                  }}
                >{item}</button>
                {#if item !== branch}
                  <button
                    type="button"
                    class="row-action shown"
                    title="Merge into {branch || 'current branch'}"
                    aria-label="Merge {item}"
                    onclick={() => {
                      menuOpen = false;
                      onMergeBranch(item);
                    }}
                  ><GitMerge size={13} /></button>
                  <button
                    type="button"
                    class="row-action shown"
                    title="Delete branch"
                    aria-label="Delete {item}"
                    onclick={() => {
                      menuOpen = false;
                      onDeleteBranch(item);
                    }}
                  ><Trash2 size={13} /></button>
                {/if}
              </div>
            {/each}
            <button
              type="button"
              class="branch-pick new"
              role="menuitem"
              onclick={() => {
                menuOpen = false;
                onNewBranch();
              }}
            ><Plus size={13} /> New branch</button>
          </div>
        {/if}
      </div>
      <button type="button" class="icon-button" title="Fetch" aria-label="Fetch" onclick={onFetch}><Download size={14} /></button>
      <button type="button" class="icon-button" title="Pull" aria-label="Pull" onclick={onPull}><ArrowDown size={14} /></button>
      <button type="button" class="icon-button" title="Push" aria-label="Push" onclick={onPush}><ArrowUp size={14} /></button>
      <button type="button" class="icon-button" title="Sync" aria-label="Sync" onclick={onSync}><RefreshCw size={14} /></button>
    </div>
    {#if notice}
      <div class="git-note">
        <p>{notice}</p>
        {#if rejected}
          <button type="button" class="text-button" onclick={onPull}>Pull</button>
        {:else if publishOffer}
          <button type="button" class="text-button" onclick={onPublish}>Publish</button>
        {/if}
      </div>
    {/if}
    {#if log.length > 0}
      <ul class="log">
        {#each log as entry (entry.hash)}
          <li title={entry.author}><code>{entry.hash}</code> {entry.summary}</li>
        {/each}
      </ul>
    {/if}
    {#if output}
      <pre class="git-output" data-selectable>{output}</pre>
    {/if}
    <div class="stash-row">
      <button type="button" class="text-button" onclick={onStash}><Archive size={14} /> Stash</button>
    </div>
    {#if stashes.length > 0}
      <ul class="stash-list">
        {#each stashes as entry (entry.id)}
          <li class="stash-item">
            <span title={entry.id}>{entry.summary}</span>
            <button type="button" class="text-button" onclick={() => onRestoreStash(entry.id)}>Restore</button>
          </li>
        {/each}
      </ul>
    {/if}
    <textarea
      bind:value={commitMessage}
      rows="3"
      placeholder={merging ? "Merge message" : "Commit message"}
      aria-label="Commit message"
      onkeydown={(event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          void submit();
        }
      }}
    ></textarea>
    <div class="commit-row">
      <button type="button" class="commit" disabled={!canCommit} onclick={() => void submit()}>
        <Check size={14} /> {merging ? "Commit merge" : "Commit"}
      </button>
      {#if merging}
        <button type="button" class="text-button" onclick={onAbort}>Abort merge</button>
      {/if}
    </div>
    {#if message}<p class="scm-note">{message}</p>{/if}
    {#snippet group(title: string, items: GitChange[], mode: "conflict" | "staged" | "unstaged" | "untracked")}
      {#if items.length > 0}
        <h3><span>{title}</span><span>{items.length}</span></h3>
        {#each items as change (change.path + mode)}
          <div class="scm-row">
            <button type="button" class="scm-file" title={change.path} onclick={() => onOpen(change.path)}>
              <span class="mark" class:added={change.status === "added"} class:untracked={change.status === "untracked"} class:conflict={change.status === "conflict"}>{mark(change)}</span>
              <span>{name(change.path)}</span>
            </button>
            {#if mode === "conflict"}
              <button type="button" class="side-button" title="Use current" aria-label="Use current" onclick={() => onTakeSide(change.path, "ours")}>Current</button>
              <button type="button" class="side-button" title="Use incoming" aria-label="Use incoming" onclick={() => onTakeSide(change.path, "theirs")}>Incoming</button>
              <button type="button" class="row-action shown" title="Mark resolved" aria-label="Mark resolved" onclick={() => onStage(change.path)}><Plus size={14} /></button>
            {:else if mode === "staged"}
              <button type="button" class="row-action" title="Compare" aria-label="Compare" onclick={() => onCompare(change.path, mode)}><GitCompare size={14} /></button>
              <button type="button" class="row-action" title="Unstage" aria-label="Unstage" onclick={() => onUnstage(change.path)}><Minus size={14} /></button>
              <button type="button" class="row-action" title="Discard" aria-label="Discard" onclick={() => onDiscard(change.path)}><Undo2 size={14} /></button>
            {:else}
              <button type="button" class="row-action" title="Compare" aria-label="Compare" onclick={() => onCompare(change.path, mode)}><GitCompare size={14} /></button>
              <button type="button" class="row-action" title="Stage" aria-label="Stage" onclick={() => onStage(change.path)}><Plus size={14} /></button>
              <button type="button" class="row-action" title="Discard" aria-label="Discard" onclick={() => onDiscard(change.path)}><Undo2 size={14} /></button>
            {/if}
          </div>
        {/each}
      {/if}
    {/snippet}
    {@render group("Conflicts", conflicts, "conflict")}
    {@render group("Staged", staged, "staged")}
    {@render group("Changes", unstaged, "unstaged")}
    {@render group("Untracked", untracked, "untracked")}
    {#if staged.length === 0 && unstaged.length === 0 && untracked.length === 0 && conflicts.length === 0}
      <p class="scm-empty">No changes</p>
    {/if}
  {/if}
</div>

<style>
  .scm {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 2px 0 12px;
    color: var(--fg);
  }

  .scm-empty,
  .scm-note {
    margin: 0;
    padding: 4px 4px 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.4;
    user-select: none;
  }

  .branch-row {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
  }

  .branch-menu {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  textarea,
  .commit,
  button {
    font: inherit;
  }

  textarea,
  .commit,
  .branch-current,
  .branch-list {
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--fg);
    border-radius: var(--radius-sm);
  }

  .branch-current {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 26px;
    padding: 0 6px;
    color: var(--text);
    cursor: pointer;
  }

  .branch-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
  }

  .counts {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex: none;
    color: var(--muted);
    font-size: 11px;
  }

  .branch-list {
    position: absolute;
    z-index: 6;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    max-height: 180px;
    overflow: auto;
    padding: 4px;
    background: var(--raised);
    box-shadow: var(--shadow-pop);
  }

  .branch-item {
    display: flex;
    align-items: center;
    border-radius: var(--radius-sm);
  }

  .branch-item.active {
    color: var(--accent);
  }

  .branch-item:hover,
  .branch-pick.new:hover {
    background: var(--hover);
  }

  .branch-pick {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 6px;
    border: 0;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  textarea:focus,
  .commit:focus-visible,
  .branch-current:focus-visible,
  .text-button:focus-visible,
  .side-button:focus-visible,
  .icon-button:focus-visible {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }

  .icon-button,
  .row-action {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }

  .icon-button:hover,
  .row-action:hover {
    background: var(--hover);
    color: var(--text);
  }

  .git-note {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }

  .git-note p {
    flex: 1;
    min-width: 0;
    margin: 0;
    color: var(--fg);
    font-size: 12px;
    line-height: 1.4;
  }

  .text-button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
    height: 24px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text);
    cursor: pointer;
  }

  .text-button:hover {
    background: var(--hover);
  }

  .commit-row,
  .stash-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .stash-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .stash-item {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 2px 0;
  }

  .stash-item span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    font-size: 12px;
  }

  .side-button {
    flex: none;
    height: 22px;
    padding: 0 6px;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text);
    font-size: 11px;
    cursor: pointer;
  }

  .side-button:hover {
    background: var(--hover);
  }

  textarea {
    width: 100%;
    min-height: 64px;
    padding: 6px 8px;
    resize: vertical;
  }

  textarea::placeholder {
    color: var(--muted);
  }

  .commit {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 28px;
    padding: 0 10px;
    color: var(--muted);
    cursor: pointer;
  }

  .commit:not(:disabled) {
    border-color: transparent;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }

  .commit:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent) 86%, var(--text));
  }

  .commit:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .log {
    margin: 0;
    padding: 0 2px;
    list-style: none;
    max-height: 96px;
    overflow: auto;
    color: var(--muted);
    font-size: 12px;
  }

  .log li {
    padding: 2px 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .log code {
    color: var(--accent);
  }

  .git-output {
    margin: 0;
    max-height: 96px;
    overflow: auto;
    padding: 6px 8px;
    white-space: pre-wrap;
    color: var(--fg);
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    font-size: 12px;
  }

  h3 {
    display: flex;
    justify-content: space-between;
    margin: 6px 4px 0;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }

  .scm-row {
    display: flex;
    align-items: center;
    min-width: 0;
    border-radius: var(--radius-sm);
  }

  .scm-row:hover,
  .scm-row:focus-within {
    background: var(--hover);
  }

  .scm-file {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 4px 0 6px;
    border: 0;
    background: transparent;
    color: var(--fg);
    text-align: left;
    cursor: pointer;
  }

  .scm-file span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mark {
    width: 12px;
    flex: none;
    font-size: 11px;
    font-weight: 700;
    color: var(--git-modified);
  }

  .mark.added {
    color: var(--git-added);
  }

  .mark.untracked {
    color: var(--git-untracked);
  }

  .mark.conflict {
    color: var(--error);
  }

  .row-action {
    flex: none;
    opacity: 0;
  }

  .row-action.shown,
  .scm-row:hover .row-action,
  .scm-row:focus-within .row-action,
  .branch-item:hover .row-action,
  .branch-item:focus-within .row-action {
    opacity: 1;
  }
</style>
