<script lang="ts">
  import FilePlus from "@lucide/svelte/icons/file-plus";
  import X from "@lucide/svelte/icons/x";
  import { validateEntryName } from "$lib/paths";

  let {
    title,
    error = "",
    initial = "",
    onSubmit,
    onCancel,
  }: {
    title: string;
    error?: string;
    initial?: string;
    onSubmit: (name: string) => void;
    onCancel: () => void;
  } = $props();

  let name = $state("");

  $effect(() => {
    name = initial;
  });
  let localError = $state("");
  let input = $state<HTMLInputElement | undefined>(undefined);

  $effect(() => {
    input?.focus();
  });

  function submit(event: Event) {
    event.preventDefault();
    const message = validateEntryName(name);
    if (message) {
      localError = message;
      return;
    }
    localError = "";
    onSubmit(name.trim());
  }
</script>

<div class="backdrop" role="presentation">
  <form class="dialog" onsubmit={submit}>
    <header>
      <span class="dialog-title"><FilePlus size={16} /><h2>{title}</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onCancel}><X size={14} /></button>
    </header>
    <input
      bind:this={input}
      bind:value={name}
      placeholder="Name"
      autocomplete="off"
      spellcheck="false"
      onkeydown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
    />
    {#if localError || error}
      <p class="error">{localError || error}</p>
    {/if}
    <div class="actions">
      <button type="button" onclick={onCancel}>Cancel</button>
      <button type="submit" class="primary">Create</button>
    </div>
  </form>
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
    width: min(360px, calc(100vw - 32px));
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    background: var(--panel);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  header,
  .dialog-title {
    display: flex;
    align-items: center;
  }

  header {
    justify-content: space-between;
  }

  .dialog-title {
    gap: 8px;
  }

  h2 {
    margin: 0;
    font-size: 16px;
    color: var(--text);
  }

  .icon-button,
  button.primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .icon-button {
    width: 26px;
    height: 26px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    color: var(--muted);
  }

  button.primary {
    border-color: var(--accent);
  }

  input,
  button {
    border: 1px solid var(--border);
    background: var(--hover);
    color: inherit;
    border-radius: 4px;
    padding: 6px 8px;
  }

  button {
    cursor: pointer;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .error {
    margin: 0;
    color: var(--error);
  }
</style>
