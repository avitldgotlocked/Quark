<script lang="ts">
  import Puzzle from "@lucide/svelte/icons/puzzle";
  import {
    errorMessage,
    marketplaceDetails,
    marketplaceSearch,
    type MarketplaceDetails,
    type MarketplaceItem,
  } from "$lib/api";
  import { catalogueImage, engineProblem, marketplaceAction } from "$lib/marketplace";

  let {
    installed,
    onInstall,
    onRemove,
  }: {
    installed: { id: string; version: string }[];
    onInstall: (id: string) => Promise<void>;
    onRemove: (id: string) => Promise<void>;
  } = $props();

  let query = $state("");
  let items = $state<MarketplaceItem[]>([]);
  let details = $state<MarketplaceDetails | null>(null);
  let selectedId = $state<string | null>(null);
  let loading = $state(false);
  let busy = $state(false);
  let error = $state("");
  let started = false;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  let selected = $derived(items.find((item) => item.id === selectedId) ?? null);
  let shown = $derived(details && details.id === selectedId ? details : selected);
  let action = $derived.by(() => {
    if (!shown) return "install" as const;
    const local = installed.find((item) => item.id === shown.id);
    return marketplaceAction(local?.version ?? null, shown.version);
  });
  let compatibility = $derived(shown ? engineProblem(shown.engines ?? "") : null);

  $effect(() => {
    if (started) return;
    started = true;
    void runSearch("");
  });

  function scheduleSearch(value: string) {
    clearTimeout(timer);
    timer = setTimeout(() => void runSearch(value), 250);
  }

  async function runSearch(value: string) {
    const ticket = ++generation;
    loading = true;
    error = "";
    try {
      const page = await marketplaceSearch(value, 1);
      if (ticket !== generation) return;
      const found = page.extensions ?? [];
      items = found;
      const missing = found.filter((item) => !catalogueImage(item.icon));
      if (missing.length === 0) return;
      const icons = await Promise.all(
        missing.map(async (item) => {
          try {
            const detail = await marketplaceDetails(item.id);
            return [item.id, detail.icon] as const;
          } catch {
            return [item.id, null] as const;
          }
        }),
      );
      if (ticket !== generation) return;
      const byId = new Map(icons);
      items = found.map((item) => (catalogueImage(item.icon) ? item : { ...item, icon: byId.get(item.id) ?? null }));
    } catch (caught) {
      if (ticket !== generation) return;
      items = [];
      error = catalogueError(caught);
    } finally {
      if (ticket === generation) loading = false;
    }
  }

  async function openExtension(id: string) {
    selectedId = id;
    details = null;
    error = "";
    try {
      const next = await marketplaceDetails(id);
      if (selectedId === id) details = next;
    } catch (caught) {
      if (selectedId === id) error = catalogueError(caught);
    }
  }

  async function runAction() {
    if (!shown || busy) return;
    if (action !== "uninstall" && compatibility) {
      error = compatibility;
      return;
    }
    busy = true;
    error = "";
    try {
      if (action === "uninstall") await onRemove(shown.id);
      else await onInstall(shown.id);
    } catch (caught) {
      error = catalogueError(caught);
    } finally {
      busy = false;
    }
  }

  function catalogueError(caught: unknown) {
    const message = errorMessage(caught);
    if (message.includes("invoke")) return "The catalogue is available in the Quark app.";
    return message;
  }

  function label() {
    if (busy) {
      if (action === "update") return "Updating...";
      if (action === "uninstall") return "Removing...";
      return "Installing...";
    }
    if (action === "update") return "Update";
    if (action === "uninstall") return "Uninstall";
    return "Install";
  }
</script>

<div class="marketplace">
  {#if selectedId && shown}
    <div class="marketplace-scroll">
      <button type="button" class="ui-button market-back" onclick={() => (selectedId = null)}>Back</button>
      <div class="market-heading">
        {#if catalogueImage(shown.icon)}
          <img class="market-icon" src={catalogueImage(shown.icon)} alt="" />
        {:else}
          <span class="market-icon placeholder"><Puzzle size={18} /></span>
        {/if}
        <div>
          <h2>{shown.name}</h2>
          <p>{shown.publisher}{#if shown.publisher === "Avitld"} <span class="official">Official</span>{/if} · {shown.version}</p>
        </div>
      </div>
      <p>{shown.description || "No description."}</p>
      {#if compatibility && action !== "uninstall"}<p class="market-error">{compatibility}</p>{/if}
      {#if error}<p class="market-error">{error}</p>{/if}
      <button type="button" class="ui-button primary" disabled={busy || (action !== "uninstall" && Boolean(compatibility))} onclick={() => void runAction()}>
        {label()}
      </button>
      {#if (shown.permissions ?? []).length > 0}
        <h3>Permissions</h3>
        <ul>
          {#each shown.permissions as permission (permission)}
            <li>{permission}</li>
          {/each}
        </ul>
      {/if}
      {#if details?.screenshots?.length}
        <h3>Screenshots</h3>
        {#each details.screenshots as shot (shot)}
          {#if catalogueImage(shot)}
            <img class="market-shot" src={catalogueImage(shot)} alt="" />
          {/if}
        {/each}
      {/if}
    </div>
  {:else}
    <label class="market-search">
      <span class="sr">Search extensions</span>
      <input
        type="search"
        placeholder="Search extensions"
        bind:value={query}
        oninput={() => scheduleSearch(query)}
      />
    </label>
    <div class="marketplace-scroll">
      {#if error}
        <p class="market-error">{error}</p>
      {:else if loading && items.length === 0}
        <p class="hint">Loading extensions...</p>
      {:else if items.length === 0}
        <p class="hint">No extensions found.</p>
      {/if}
      {#each items as item (item.id)}
        <button type="button" class="market-row" onclick={() => void openExtension(item.id)}>
          {#if catalogueImage(item.icon)}
            <img class="market-icon" src={catalogueImage(item.icon)} alt="" />
          {:else}
            <span class="market-icon placeholder"><Puzzle size={16} /></span>
          {/if}
          <span class="market-copy">
            <strong>{item.name}{#if installed.some((entry) => entry.id === item.id)} <span class="market-state">Installed</span>{/if}</strong>
            <small>{item.publisher}{#if item.publisher === "Avitld"} <span class="official">Official</span>{/if}</small>
            <small>{item.description}</small>
          </span>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .marketplace-scroll {
    padding: 4px 0 12px;
  }

  .market-search {
    display: block;
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 2px 0 8px;
    background: var(--panel);
  }

  .market-search input {
    width: 100%;
    box-sizing: border-box;
    height: 30px;
    margin: 0;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    outline: none;
    appearance: none;
  }

  .market-search input::placeholder {
    color: var(--muted);
  }

  .market-search input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }

  .market-search input::-webkit-search-decoration,
  .market-search input::-webkit-search-cancel-button,
  .market-search input::-webkit-search-results-button {
    appearance: none;
    display: none;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }

  .market-row {
    display: flex;
    gap: 10px;
    width: 100%;
    text-align: left;
    background: transparent;
    color: inherit;
    border: 0;
    border-radius: var(--radius);
    padding: 8px;
    cursor: pointer;
  }

  .market-row:hover {
    background: var(--hover);
  }

  .market-copy {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .market-row small {
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .market-icon {
    width: 32px;
    height: 32px;
    flex: none;
    border-radius: var(--radius);
    object-fit: cover;
    background: var(--bg);
  }

  .placeholder {
    display: grid;
    place-items: center;
    color: var(--muted);
  }

  .market-state {
    margin-left: 6px;
    color: var(--accent);
    font-size: 12px;
    font-weight: 500;
  }

  .official {
    display: inline-flex;
    align-items: center;
    margin-left: 6px;
    padding: 0 6px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent);
    font-size: 10px;
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    vertical-align: 1px;
  }

  .market-back {
    margin: 8px 12px;
    color: var(--fg);
  }

  .market-heading {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 0 12px;
  }

  .market-heading h2,
  .marketplace h3 {
    margin: 0;
    font-size: 14px;
  }

  .market-heading p,
  .marketplace-scroll > p,
  .marketplace-scroll > ul {
    margin: 8px 12px;
  }

  .market-heading p,
  .marketplace-scroll > ul {
    color: var(--muted);
  }

  .marketplace-scroll > .ui-button {
    margin: 0 12px 8px;
  }

  .market-shot {
    display: block;
    width: calc(100% - 24px);
    margin: 8px 12px;
    border-radius: var(--radius-lg);
  }

  .market-error {
    color: var(--error);
  }
</style>
