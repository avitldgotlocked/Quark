<script lang="ts">
  import Command from "@lucide/svelte/icons/command";
  import X from "@lucide/svelte/icons/x";
  import { rankItems } from "$lib/quickOpen";

  type Item = { id: string; title: string; recent?: boolean };

  let {
    items,
    title = "Command Palette",
    placeholder = "Type a command",
    onRun,
    onQuery,
    onClose,
  }: {
    items: Item[];
    title?: string;
    placeholder?: string;
    onRun: (id: string) => void;
    onQuery?: (query: string) => void;
    onClose: () => void;
  } = $props();

  let query = $state("");
  let index = $state(0);
  let input: HTMLInputElement | undefined;

  let filtered = $derived(rankItems(items, query));

  $effect(() => {
    query;
    index = 0;
    onQuery?.(query);
  });

  $effect(() => {
    input?.focus();
  });

  function choose(id: string) {
    onRun(id);
    onClose();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      index = Math.min(index + 1, Math.max(filtered.length - 1, 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      index = Math.max(index - 1, 0);
    } else if (event.key === "Enter" && filtered[index]) {
      event.preventDefault();
      choose(filtered[index].id);
    }
  }
</script>

<div class="backdrop top" role="presentation" onclick={onClose}>
  <div
    class="dialog palette"
    role="dialog"
    tabindex="-1"
    aria-labelledby="palette-title"
    onclick={(event) => event.stopPropagation()}
    onkeydown={onKeydown}
  >
    <header>
      <span class="dialog-title"><Command size={16} /><h2 id="palette-title">{title}</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onClose}><X size={14} /></button>
    </header>
    <input
      bind:this={input}
      bind:value={query}
      {placeholder}
      aria-label={title}
    />
    <div class="results" role="listbox">
      {#each filtered as item, itemIndex (item.id)}
        <button
          type="button"
          role="option"
          class:active={itemIndex === index}
          aria-selected={itemIndex === index}
          onclick={() => choose(item.id)}
        >
          {item.title}
        </button>
      {/each}
      {#if filtered.length === 0}
        <p class="no-results">No commands match “{query}”.</p>
      {/if}
    </div>
  </div>
</div>
