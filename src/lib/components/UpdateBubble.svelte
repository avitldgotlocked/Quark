<script lang="ts">
  import X from "@lucide/svelte/icons/x";

  let {
    version,
    onUpdate,
    onDismiss,
  }: {
    version: string;
    onUpdate: () => void;
    onDismiss: () => void;
  } = $props();
</script>

<div class="bubble" role="status">
  <p>Quark {version} is available</p>
  <button type="button" class="primary" onclick={onUpdate}>Update</button>
  <button type="button" class="icon" aria-label="Dismiss update" onclick={onDismiss}><X size={14} /></button>
</div>

<style>
  .bubble {
    position: fixed;
    left: 12px;
    bottom: 40px;
    z-index: 25;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: min(360px, calc(100vw - 24px));
    padding: 8px 8px 8px 12px;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
  }

  p {
    margin: 0;
    font-size: 13px;
  }

  button {
    border: 0;
    border-radius: var(--radius-sm);
    cursor: pointer;
  }

  .primary {
    padding: 4px 10px;
    background: var(--accent);
    color: var(--bg, #111);
  }

  .icon {
    display: inline-flex;
    padding: 4px;
    background: transparent;
    color: var(--muted);
  }

  .icon:hover {
    color: var(--text);
    background: var(--hover);
  }
</style>
