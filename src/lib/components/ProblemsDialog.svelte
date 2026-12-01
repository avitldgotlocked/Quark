<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import X from "@lucide/svelte/icons/x";
  import type { LspDiagnostic } from "$lib/api";

  let {
    items,
    onOpen,
    onClose,
  }: {
    items: { path: string; diagnostic: LspDiagnostic }[];
    onOpen: (path: string, line: number) => void;
    onClose: () => void;
  } = $props();
</script>

<div class="backdrop" role="presentation" onclick={onClose}>
  <div
    class="dialog"
    role="dialog"
    tabindex="-1"
    aria-labelledby="problems-title"
    onclick={(event) => event.stopPropagation()}
    onkeydown={(event) => {
      if (event.key === "Escape") onClose();
    }}
  >
    <header>
      <span class="dialog-title"><CircleAlert size={16} /><h2 id="problems-title">Problems</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onClose}><X size={14} /></button>
    </header>
    <div class="results">
      {#if items.length === 0}
        <p>No problems.</p>
      {/if}
      {#each items as item (`${item.path}:${item.diagnostic.line}:${item.diagnostic.message}`)}
        <button type="button" onclick={() => onOpen(item.path, item.diagnostic.line)}>
          {item.path}:{item.diagnostic.line} {item.diagnostic.message}
        </button>
      {/each}
    </div>
  </div>
</div>
