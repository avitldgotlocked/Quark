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
        {#if tab.dirty}<span class="dirty">●</span>{/if}
        <span class="label">{tab.name}</span>
      </button>
      <button
        type="button"
        class="close"
        aria-label={`Close ${tab.name}`}
        onclick={() => onClose(tab.path)}
      >
        <X size={14} />
      </button>
    </div>
  {/each}
</div>

<style>
  .tabs {
    display: flex;
    align-items: stretch;
    gap: 2px;
    min-height: 36px;
    overflow-x: auto;
    background: var(--panel);
    border-bottom: 1px solid var(--border);
  }

  .tab {
    display: flex;
    align-items: center;
    max-width: 220px;
    color: var(--fg);
  }

  .tab.active {
    background: var(--bg);
    color: var(--text);
  }

  .tab.dragging {
    opacity: 0.55;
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
    gap: 6px;
    min-width: 0;
    padding: 8px 4px 8px 12px;
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dirty {
    color: var(--dirty);
    font-size: 10px;
  }

  .close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    margin-right: 4px;
    padding: 0;
    border-radius: 4px;
    color: var(--muted);
  }

  .close:hover {
    background: var(--hover);
    color: var(--text);
  }

  .close:hover,
  .tab-select:hover {
    color: var(--text);
  }
</style>
