<script lang="ts">
  import { validateEntryName } from "$lib/paths";
  import { untrack, type Snippet } from "svelte";

  let {
    leading,
    initial,
    selectStem = false,
    isDir = false,
    error = "",
    onSubmit,
    onCancel,
  }: {
    leading: Snippet;
    initial: string;
    selectStem?: boolean;
    isDir?: boolean;
    error?: string;
    onSubmit: (name: string) => void;
    onCancel: () => void;
  } = $props();

  let name = $state(untrack(() => initial));
  let localError = $state("");
  let input = $state<HTMLInputElement | undefined>(undefined);
  let settled = false;
  let ready = false;

  $effect(() => {
    const field = input;
    if (!field) return;
    field.focus();
    const selectTimer = setTimeout(() => {
      const dot = field.value.lastIndexOf(".");
      const end = selectStem && dot > 0 ? dot : field.value.length;
      field.setSelectionRange(0, end);
    }, 0);
    const readyTimer = setTimeout(() => {
      ready = true;
    }, 200);
    return () => {
      clearTimeout(selectTimer);
      clearTimeout(readyTimer);
    };
  });

  $effect(() => {
    if (error) settled = false;
  });

  function commit() {
    if (settled) return;
    const trimmed = name.trim();
    if (trimmed === initial) {
      cancel();
      return;
    }
    const message = validateEntryName(name);
    if (message) {
      localError = message;
      input?.focus();
      return;
    }
    settled = true;
    onSubmit(trimmed);
  }

  function cancel() {
    if (settled) return;
    settled = true;
    onCancel();
  }
</script>

<div class="tree-item editing" class:dir={isDir}>
  {@render leading()}
  <input
    bind:this={input}
    bind:value={name}
    aria-label={isDir ? "Folder name" : "File name"}
    autocomplete="off"
    spellcheck="false"
    onkeydown={(event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancel();
      }
    }}
    onblur={() => {
      if (!ready) {
        input?.focus();
        return;
      }
      if (!name.trim() || name.trim() === initial) cancel();
      else commit();
    }}
  />
</div>
{#if localError || error}
  <div class="tree-meta error">{localError || error}</div>
{/if}

<style>
  .editing {
    cursor: text;
  }

  input {
    flex: 1;
    min-width: 0;
    height: 20px;
    margin: 0;
    padding: 0 4px;
    border: 1px solid var(--accent);
    border-radius: var(--radius-sm);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    outline: none;
  }
</style>
