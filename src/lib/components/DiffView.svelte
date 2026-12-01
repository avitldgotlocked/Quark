<script lang="ts">
  import GitCompare from "@lucide/svelte/icons/git-compare";
  import X from "@lucide/svelte/icons/x";
  import { alignLines, type DiffPart, type DiffSide } from "$lib/lineDiff";
  let {
    name,
    before,
    after,
    beforeLabel = "HEAD",
    afterLabel = "Working copy",
    onClose,
  }: {
    name: string;
    before: string;
    after: string;
    beforeLabel?: string;
    afterLabel?: string;
    onClose: () => void;
  } = $props();

  let pairs = $derived(alignLines(before, after));

  function shown(parts: DiffPart[]) {
    if (parts.length === 0) return [{ text: "\u00a0", changed: false }];
    return parts.map((part) => ({ text: part.text.length > 0 ? part.text : "\u00a0", changed: part.changed }));
  }
</script>

<div class="backdrop" role="presentation" onclick={onClose}>
  <div
    class="dialog"
    role="dialog"
    aria-labelledby="diff-title"
    tabindex="-1"
    onclick={(event) => event.stopPropagation()}
    onkeydown={(event) => {
      if (event.key === "Escape") onClose();
    }}
  >
    <header>
      <span class="dialog-title"><GitCompare size={16} /><h2 id="diff-title">{name}</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onClose}><X size={14} /></button>
    </header>
    <div class="columns">
      <div class="labels">
        <h3>{beforeLabel}</h3>
        <h3>{afterLabel}</h3>
        {#if !before || !after}
          <p class="note">{before ? "" : "No committed version"}</p>
          <p class="note"></p>
        {/if}
      </div>
      <div class="grid">
        {#each pairs as pair, index (index)}
          {@render side(pair.left, index, "l")}
          {@render side(pair.right, index, "r")}
        {/each}
      </div>
    </div>
    {#snippet side(column: DiffSide, index: number, edge: string)}
      <div class="cell" class:remove={column.kind === "remove"} class:add={column.kind === "add"} class:pad={column.kind === "pad"} class:pad-add={column.kind === "pad" && edge === "l"} class:pad-remove={column.kind === "pad" && edge === "r"}>
        {#each column.lines as line, lineIndex (`${index}-${edge}-${lineIndex}`)}
          <div class="line">
            {#each shown(line) as part, partIndex (`${index}-${edge}-${lineIndex}-${partIndex}`)}
              <span class:hit={part.changed}>{part.text}</span>
            {/each}
          </div>
        {/each}
        {#if column.label}
          <span class="pad-label">{column.label}</span>
        {/if}
      </div>
    {/snippet}
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.45);
  }

  .dialog {
    width: min(960px, calc(100vw - 32px));
    height: min(640px, calc(100vh - 32px));
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 16px;
    background: var(--panel);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  header {
    display: flex;
    gap: 12px;
  }

  .columns {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .labels {
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: 12px;
  }

  header {
    align-items: center;
    justify-content: space-between;
  }

  h2,
  h3 {
    margin: 0;
  }

  h3 {
    font-size: 12px;
    color: var(--muted);
  }

  .note {
    min-height: 1.2em;
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }

  .grid {
    flex: 1;
    min-height: 0;
    overflow: auto;
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: stretch;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 4px;
    font-family: Consolas, "Cascadia Mono", ui-monospace, monospace;
    font-size: 12px;
    line-height: 1.45;
  }

  .cell {
    min-width: 0;
  }

  .cell:nth-child(2n) {
    border-left: 1px solid var(--border);
  }

  .cell.remove {
    background: color-mix(in srgb, var(--error) 28%, var(--bg));
  }

  .cell.add {
    background: color-mix(in srgb, var(--git-added) 28%, var(--bg));
  }

  .cell.pad {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .cell.pad-add {
    background: color-mix(in srgb, var(--git-added) 14%, var(--bg));
  }

  .cell.pad-remove {
    background: color-mix(in srgb, var(--error) 14%, var(--bg));
  }

  .pad-label {
    color: var(--muted);
    font-family: "Segoe UI", sans-serif;
    font-size: 12px;
  }

  .line {
    min-height: 1.45em;
    padding: 0 8px;
    white-space: pre;
  }

  .cell.remove .hit {
    background: color-mix(in srgb, var(--error) 62%, var(--bg));
    border-radius: 2px;
  }

  .cell.add .hit {
    background: color-mix(in srgb, var(--git-added) 62%, var(--bg));
    border-radius: 2px;
  }

  button:not(.icon-button) {
    border: 1px solid var(--border);
    background: var(--hover);
    color: inherit;
    border-radius: 4px;
    padding: 4px 8px;
    cursor: pointer;
  }
</style>
