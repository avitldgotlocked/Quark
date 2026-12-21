<script lang="ts">
  import File from "@lucide/svelte/icons/file";
  import Folder from "@lucide/svelte/icons/folder";
  import { validateEntryName } from "$lib/paths";

  let {
    kind,
    error = "",
    onSubmit,
    onCancel,
  }: {
    kind: "file" | "dir";
    error?: string;
    onSubmit: (name: string) => void;
    onCancel: () => void;
  } = $props();

  let name = $state("");
  let localError = $state("");
  let input = $state<HTMLInputElement | undefined>(undefined);
  let settled = false;
  let ready = false;

  $effect(() => {
    input?.focus();
    const timer = setTimeout(() => {
      ready = true;
    }, 200);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (error) settled = false;
  });

  function commit() {
    if (settled) return;
    const message = validateEntryName(name);
    if (message) {
      localError = message;
      input?.focus();
      return;
    }
    settled = true;
    onSubmit(name.trim());
  }

  function cancel() {
    if (settled) return;
    settled = true;
    onCancel();
  }
</script>

<li class="tree-create">
  <span class="twist"></span>
  <span class="icon">
    {#if kind === "dir"}
      <Folder size={15} />
    {:else}
      <File size={15} />
    {/if}
  </span>
  <input
    bind:this={input}
    bind:value={name}
    aria-label={kind === "dir" ? "New folder name" : "New file name"}
    placeholder={kind === "dir" ? "Folder name" : "File name"}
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
      if (name.trim()) commit();
      else cancel();
    }}
  />
</li>
{#if localError || error}
  <li class="tree-meta error">{localError || error}</li>
{/if}

<style>
  .tree-create {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    padding: 0 8px 0 6px;
  }

  .twist,
  .icon {
    display: grid;
    place-items: center;
    width: 16px;
    flex: none;
    color: var(--muted);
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
