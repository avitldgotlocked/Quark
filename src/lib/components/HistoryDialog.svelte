<script lang="ts">
  import History from "@lucide/svelte/icons/history";
  import X from "@lucide/svelte/icons/x";
  import type { HistoryEntry } from "$lib/api";

  let {
    entries,
    onRestore,
    onClose,
  }: {
    entries: HistoryEntry[];
    onRestore: (id: string) => void;
    onClose: () => void;
  } = $props();

  function label(entry: HistoryEntry): string {
    const date = new Date(entry.savedAt);
    if (Number.isNaN(date.getTime())) return entry.id;
    return date.toLocaleString();
  }
</script>

<div class="backdrop" role="presentation" onclick={onClose}>
  <div
    class="dialog"
    role="dialog"
    tabindex="-1"
    aria-labelledby="history-title"
    onclick={(event) => event.stopPropagation()}
    onkeydown={(event) => {
      if (event.key === "Escape") onClose();
    }}
  >
    <header>
      <span class="dialog-title"><History size={16} /><h2 id="history-title">Local History</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onClose}><X size={14} /></button>
    </header>
    <div class="results">
      {#if entries.length === 0}
        <p>No saved snapshots for this file.</p>
      {/if}
      {#each entries as entry (entry.id)}
        <button type="button" onclick={() => onRestore(entry.id)}>{label(entry)}</button>
      {/each}
    </div>
  </div>
</div>
