<script lang="ts">
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import type { ReplaceMatch, SearchMatch, TextMatchOptions } from "$lib/api";

  let {
    onSearch,
    onPreview,
    onReplace,
    onOpen,
    onClose,
  }: {
    onSearch: (query: string, options: TextMatchOptions) => Promise<SearchMatch[]>;
    onPreview: (query: string, replacement: string, options: TextMatchOptions) => Promise<ReplaceMatch[]>;
    onReplace: (query: string, replacement: string, options: TextMatchOptions) => Promise<string>;
    onOpen: (match: SearchMatch) => void;
    onClose: () => void;
  } = $props();

  let query = $state("");
  let replacement = $state("");
  let caseSensitive = $state(true);
  let wholeWord = $state(false);
  let useRegex = $state(false);

  function options(): TextMatchOptions {
    return { caseSensitive, wholeWord, regex: useRegex };
  }
  let results = $state<Array<SearchMatch | ReplaceMatch>>([]);
  let message = $state("");
  let input: HTMLInputElement | undefined;

  $effect(() => {
    input?.focus();
  });

  async function search() {
    message = "";
    try {
      results = await onSearch(query, options());
      if (query.trim() && results.length === 0) message = "No matches.";
    } catch (error) {
      results = [];
      message = error instanceof Error ? error.message : String(error);
    }
  }

  async function preview() {
    message = "";
    try {
      results = await onPreview(query, replacement, options());
      if (query && results.length === 0) message = "No matches.";
    } catch (error) {
      results = [];
      message = error instanceof Error ? error.message : String(error);
    }
  }

  async function apply() {
    try {
      message = await onReplace(query, replacement, options());
      results = await onPreview(query, replacement, options());
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
  }
</script>

<div class="backdrop" role="presentation" onclick={onClose}>
  <div
    class="dialog"
    role="dialog"
    tabindex="-1"
    aria-labelledby="find-title"
    onclick={(event) => event.stopPropagation()}
    onkeydown={(event) => {
      if (event.key === "Escape") onClose();
    }}
  >
    <header>
      <span class="dialog-title"><Search size={16} /><h2 id="find-title">Find in Files</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onClose}><X size={14} /></button>
    </header>
    <input
      bind:this={input}
      bind:value={query}
      placeholder="Search text"
      aria-label="Search text"
      onkeydown={(event) => {
        if (event.key === "Enter") void search();
      }}
    />
    <input bind:value={replacement} placeholder="Replace with" aria-label="Replacement" />
    <div class="dialog-actions">
      <label><input type="checkbox" bind:checked={caseSensitive} /> Match case</label>
      <label><input type="checkbox" bind:checked={wholeWord} /> Whole word</label>
      <label><input type="checkbox" bind:checked={useRegex} /> Regex</label>
    </div>
    <div class="dialog-actions">
      <button type="button" onclick={() => void preview()}>Preview</button>
      <button type="button" class="primary" onclick={() => void apply()}>Replace All</button>
    </div>
    <div class="results">
      {#each results as match (`${match.path}:${match.line}:${match.preview}`)}
        <button type="button" onclick={() => onOpen(match)}>
          {match.path}:{match.line} {match.preview}
        </button>
      {/each}
      {#if message}<p>{message}</p>{/if}
    </div>
  </div>
</div>
