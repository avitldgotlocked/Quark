<script lang="ts">
  import Puzzle from "@lucide/svelte/icons/puzzle";
  import X from "@lucide/svelte/icons/x";
  import type { LoadedExtension } from "$lib/extensions";

  let {
    extensions,
    selectedId = null,
    onSelect,
    onAdd,
    onInstallPackage,
    onPermission,
    onToggle,
    onReload,
    onRemove,
    onOpenFolder,
    onClose,
  }: {
    extensions: LoadedExtension[];
    selectedId?: string | null;
    onSelect: (id: string) => void;
    onAdd: () => void;
    onInstallPackage: () => void;
    onPermission: (id: string, permission: string, denied: boolean) => void;
    onToggle: (id: string, enabled: boolean) => void;
    onReload: () => void;
    onRemove: (id: string) => void;
    onOpenFolder: (id: string) => void;
    onClose: () => void;
  } = $props();

  let selected = $derived(extensions.find((item) => item.id === selectedId) ?? extensions[0] ?? null);
</script>

<div class="backdrop" role="presentation" onclick={onClose}>
  <div
    class="dialog extensions-dialog"
    role="dialog"
    tabindex="-1"
    aria-labelledby="extensions-title"
    onclick={(event) => event.stopPropagation()}
    onkeydown={(event) => {
      if (event.key === "Escape") onClose();
    }}
  >
    <header>
      <span class="dialog-title"><Puzzle size={16} /><h2 id="extensions-title">Extensions</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onClose}><X size={14} /></button>
    </header>
    <div class="dialog-actions">
      <button type="button" class="primary" onclick={onAdd}>Add Extension</button>
      <button type="button" onclick={onInstallPackage}>Install Package</button>
      <button type="button" onclick={onReload}>Reload</button>
    </div>
    <div class="extension-layout">
      <div class="results">
        {#if extensions.length === 0}
          <p>No extensions installed.</p>
        {/if}
        {#each extensions as extension (extension.id)}
          <button
            type="button"
            class:active={selected?.id === extension.id}
            onclick={() => onSelect(extension.id)}
          >
            {extension.name}
            {#if !extension.enabled}<span>Off</span>{/if}
            {#if extension.error}<span>Error</span>{/if}
          </button>
        {/each}
      </div>
      {#if selected}
        <section class="extension-detail">
          <h3>{selected.name}</h3>
          <p>{selected.publisher || selected.id}{selected.version ? ` · ${selected.version}` : ""}</p>
          <p>{selected.description || selected.id}</p>
          {#if selected.categories.length > 0}<p>{selected.categories.join(", ")}</p>{/if}
          {#if selected.error}<p>{selected.error}</p>{/if}
          {#if selected.permissions.length > 0}
            <h4>Permissions</h4>
            {#each selected.permissions as permission (permission)}
              <p>
                {permission}
                <button type="button" onclick={() => onPermission(selected.id, permission, !selected.denied.includes(permission))}>
                  {selected.denied.includes(permission) ? "Allow" : "Deny"}
                </button>
              </p>
            {/each}
          {/if}
          <div class="dialog-actions">
            <button type="button" onclick={() => onToggle(selected.id, !selected.enabled)}>
              {selected.enabled ? "Disable" : "Enable"}
            </button>
            <button type="button" onclick={() => onRemove(selected.id)}>Remove</button>
            <button type="button" onclick={() => onOpenFolder(selected.id)}>Open Folder</button>
          </div>
          {#if selected.theme}<p>Theme: {selected.theme}</p>{/if}
          {#if selected.commands.length > 0}
            <h4>Commands</h4>
            {#each selected.commands as command (command.id)}
              <p>{command.title}</p>
            {/each}
          {/if}
          {#if selected.snippets.length > 0}
            <h4>Snippets</h4>
            {#each selected.snippets as snippet (`${snippet.language}:${snippet.label}`)}
              <p>{snippet.language}: {snippet.label}</p>
            {/each}
          {/if}
          {#if selected.logs.length > 0}
            <h4>Log</h4>
            <pre class="log" data-selectable>{selected.logs.join("\n")}</pre>
          {/if}
          {#if selected.keybindings.length > 0}
            <h4>Keybindings</h4>
            {#each selected.keybindings as binding (`${binding.command}:${binding.key}`)}
              <p>{binding.key} {binding.command}</p>
            {/each}
          {/if}
        </section>
      {/if}
    </div>
  </div>
</div>

<style>
  .extensions-dialog {
    width: min(760px, calc(100vw - 48px));
  }

  .extension-layout {
    display: grid;
    grid-template-columns: minmax(180px, 240px) minmax(0, 1fr);
    gap: 12px;
    min-height: 240px;
  }

  .log {
    max-height: 140px;
    overflow: auto;
    white-space: pre-wrap;
    font-family: Consolas, monospace;
    font-size: 12px;
  }

  .results button {
    display: flex;
    justify-content: space-between;
    width: 100%;
  }

  .extension-detail h3,
  .extension-detail h4 {
    margin: 0 0 6px;
  }

  .extension-detail p {
    margin: 0 0 6px;
  }
</style>
