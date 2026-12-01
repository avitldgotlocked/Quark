<script lang="ts">
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Check from "@lucide/svelte/icons/check";
  import GitBranch from "@lucide/svelte/icons/git-branch";
  import Minus from "@lucide/svelte/icons/minus";
  import Plus from "@lucide/svelte/icons/plus";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import type { GitChange, GitLogEntry } from "$lib/api";

  let {
    repository = false,
    folderOpen = false,
    changes,
    branch = "",
    branches = [],
    log = [],
    output = "",
    message = "",
    onOpen,
    onStage,
    onUnstage,
    onDiscard,
    onCommit,
    onCheckout,
    onPush,
    onPull,
  }: {
    repository?: boolean;
    folderOpen?: boolean;
    changes: GitChange[];
    branch?: string;
    branches?: string[];
    log?: GitLogEntry[];
    output?: string;
    message?: string;
    onOpen: (path: string) => void;
    onStage: (path: string) => void;
    onUnstage: (path: string) => void;
    onDiscard: (path: string) => void;
    onCommit: (message: string) => void | Promise<void>;
    onCheckout: (name: string) => void;
    onPush: () => void;
    onPull: () => void;
  } = $props();

  let commitMessage = $state("");
  let staged = $derived(changes.filter((change) => change.staged));
  let unstaged = $derived(changes.filter((change) => change.unstaged && change.status !== "untracked"));
  let untracked = $derived(changes.filter((change) => change.status === "untracked"));
  let canCommit = $derived(repository && commitMessage.trim().length > 0 && staged.length > 0);

  $effect(() => {
    if (!repository) commitMessage = "";
  });

  function name(path: string) {
    const parts = path.split(/[/\\]/);
    return parts[parts.length - 1] ?? path;
  }

  function mark(change: GitChange) {
    if (change.status === "untracked") return "U";
    if (change.status === "added") return "A";
    return "M";
  }

  async function submit() {
    const text = commitMessage.trim();
    if (!repository || !text || staged.length === 0) return;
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
      <GitBranch size={14} />
      <select
        aria-label="Branch"
        value={branch}
        disabled={branches.length === 0}
        onchange={(event) => {
          const next = event.currentTarget.value;
          if (next && next !== branch) onCheckout(next);
        }}
      >
        {#if !branches.includes(branch)}
          <option value={branch}>{branch || "HEAD"}</option>
        {/if}
        {#each branches as name (name)}
          <option value={name}>{name}</option>
        {/each}
      </select>
      <button type="button" class="icon-button" title="Pull" aria-label="Pull" onclick={onPull}><ArrowDown size={14} /></button>
      <button type="button" class="icon-button" title="Push" aria-label="Push" onclick={onPush}><ArrowUp size={14} /></button>
    </div>
    {#if log.length > 0}
      <ul class="log">
        {#each log as entry (entry.hash)}
          <li title={entry.author}><code>{entry.hash}</code> {entry.summary}</li>
        {/each}
      </ul>
    {/if}
    {#if output}
      <pre class="git-output">{output}</pre>
    {/if}
    <textarea
      bind:value={commitMessage}
      rows="3"
      placeholder="Commit message"
      aria-label="Commit message"
      onkeydown={(event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          void submit();
        }
      }}
    ></textarea>
    <button type="button" class="commit" disabled={!canCommit} onclick={() => void submit()}>
      <Check size={14} /> Commit
    </button>
    {#if message}<p class="scm-note">{message}</p>{/if}
    {#snippet group(title: string, items: GitChange[], mode: "staged" | "unstaged" | "untracked")}
      {#if items.length > 0}
        <h3><span>{title}</span><span>{items.length}</span></h3>
        {#each items as change (change.path + mode)}
          <div class="scm-row">
            <button type="button" class="scm-file" title={change.path} onclick={() => onOpen(change.path)}>
              <span class="mark" class:added={change.status === "added"} class:untracked={change.status === "untracked"}>{mark(change)}</span>
              <span>{name(change.path)}</span>
            </button>
            {#if mode === "staged"}
              <button type="button" class="row-action" title="Unstage" aria-label="Unstage" onclick={() => onUnstage(change.path)}><Minus size={14} /></button>
            {:else}
              <button type="button" class="row-action" title="Stage" aria-label="Stage" onclick={() => onStage(change.path)}><Plus size={14} /></button>
            {/if}
            <button type="button" class="row-action" title="Discard" aria-label="Discard" onclick={() => onDiscard(change.path)}><Undo2 size={14} /></button>
          </div>
        {/each}
      {/if}
    {/snippet}
    {@render group("Staged", staged, "staged")}
    {@render group("Changes", unstaged, "unstaged")}
    {@render group("Untracked", untracked, "untracked")}
    {#if staged.length === 0 && unstaged.length === 0 && untracked.length === 0}
      <p class="scm-empty">No changes</p>
    {/if}
  {/if}
</div>

<style>
  .scm {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 8px 12px;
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

  select,
  textarea,
  .commit,
  button {
    font: inherit;
  }

  select,
  textarea,
  .commit {
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--fg);
    border-radius: 4px;
  }

  select {
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 6px;
    color: var(--text);
  }

  select:focus,
  textarea:focus,
  .commit:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: -1px;
  }

  .icon-button,
  .row-action {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
  }

  .icon-button:hover,
  .row-action:hover {
    background: var(--hover);
    color: var(--text);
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
    color: var(--muted);
    cursor: pointer;
  }

  .commit:not(:disabled) {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, var(--panel));
    color: var(--text);
  }

  .commit:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent) 28%, var(--panel));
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
    border-radius: 4px;
    font-size: 12px;
  }

  h3 {
    display: flex;
    justify-content: space-between;
    margin: 6px 4px 0;
    font-size: 11px;
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .scm-row {
    display: flex;
    align-items: center;
    min-width: 0;
    border-radius: 4px;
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

  .row-action {
    flex: none;
    opacity: 0;
  }

  .scm-row:hover .row-action,
  .scm-row:focus-within .row-action {
    opacity: 1;
  }
</style>
