<script lang="ts">
  import FileTypeIcon from "$lib/components/FileTypeIcon.svelte";
  import X from "@lucide/svelte/icons/x";

  type TabInfo = {
    path: string;
    name: string;
    dirty: boolean;
  };

  let {
    tabs,
    activePath,
    onSelect,
    onClose,
    onReorder,
  }: {
    tabs: TabInfo[];
    activePath: string | null;
    onSelect: (path: string) => void;
    onClose: (path: string) => void;
    onReorder: (from: string, to: string) => void;
  } = $props();

  let draggingPath = $state<string | null>(null);

  function beginDrag(event: PointerEvent, path: string) {
    if (event.button !== 0) return;
    const target = event.target;
    if (target instanceof Element && target.closest(".close")) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    const move = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!dragging && dx * dx + dy * dy < 16) return;
      dragging = true;
      draggingPath = path;
    };
    const finish = (endEvent: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      if (dragging) {
        const element = document.elementFromPoint(endEvent.clientX, endEvent.clientY);
        const next = element?.closest<HTMLElement>("[data-tab-path]")?.dataset.tabPath;
        if (next) onReorder(path, next);
      }
      draggingPath = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }
</script>

{#if tabs.length > 0}
<div class="tabs" role="tablist">
  {#each tabs as tab (tab.path)}
    <div
      class="tab"
      class:active={tab.path === activePath}
      class:dragging={draggingPath === tab.path}
      data-tab-path={tab.path}
      role="presentation"
      onpointerdown={(event) => beginDrag(event, tab.path)}
    >
      <button type="button" class="tab-select" role="tab" aria-selected={tab.path === activePath} title={tab.path} onclick={() => onSelect(tab.path)}>
        <FileTypeIcon name={tab.name} size={14} />
        <span class="label">{tab.name}</span>
      </button>
      <button
        type="button"
        class="close"
        class:is-dirty={tab.dirty}
        aria-label={tab.dirty ? `Close ${tab.name} (unsaved changes)` : `Close ${tab.name}`}
        title={tab.dirty ? "Unsaved changes" : undefined}
        onclick={() => onClose(tab.path)}
      >
        <span class="dirty-dot" aria-hidden="true"></span>
        <X size={13} />
      </button>
    </div>
  {/each}
</div>
{/if}

<style>
  .tabs {
    display: flex;
    align-items: center;
    gap: 2px;
    flex: none;
    height: 40px;
    padding: 0 6px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    background: var(--editor-bg);
    border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
  }

  .tabs::-webkit-scrollbar {
    display: none;
  }

  .tab {
    position: relative;
    display: flex;
    align-items: center;
    flex: none;
    max-width: 220px;
    height: 30px;
    border-radius: var(--radius);
    color: var(--muted);
    transition: background-color 90ms ease, color 90ms ease;
  }

  .tab:hover {
    background: var(--hover);
    color: var(--fg);
  }

  .tab.active {
    background: color-mix(in srgb, var(--hover) 80%, var(--editor-bg));
    color: var(--text);
  }

  .tab.active::after {
    content: "";
    position: absolute;
    left: 12px;
    right: 12px;
    bottom: -5px;
    height: 2px;
    border-radius: 2px 2px 0 0;
    background: var(--accent);
  }

  .tab.dragging {
    opacity: 0.5;
  }

  .tab-select,
  .close {
    border: 0;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  .tab-select {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    height: 100%;
    padding: 0 2px 0 10px;
    border-radius: var(--radius) 0 0 var(--radius);
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .close {
    position: relative;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    margin: 0 4px 0 2px;
    padding: 0;
    border-radius: 5px;
    color: var(--muted);
  }

  .close > :global(svg) {
    opacity: 0;
  }

  .tab:hover .close > :global(svg),
  .tab.active .close:not(.is-dirty) > :global(svg),
  .close:focus-visible > :global(svg) {
    opacity: 1;
  }

  .dirty-dot {
    position: absolute;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--dirty);
    opacity: 0;
  }

  .close.is-dirty .dirty-dot {
    opacity: 1;
  }

  .tab:hover .close.is-dirty .dirty-dot,
  .close.is-dirty:focus-visible .dirty-dot {
    opacity: 0;
  }

  .close:hover {
    background: color-mix(in srgb, var(--text) 10%, transparent);
    color: var(--text);
  }
</style>
