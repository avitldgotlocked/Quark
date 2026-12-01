<script lang="ts">
  import GitCompare from "@lucide/svelte/icons/git-compare";
  import X from "@lucide/svelte/icons/x";
  let {
    name,
    before,
    after,
    onClose,
  }: {
    name: string;
    before: string;
    after: string;
    onClose: () => void;
  } = $props();

  let left: HTMLPreElement | undefined;
  let right: HTMLPreElement | undefined;
  let syncing = false;

  function sync(source: HTMLPreElement, target: HTMLPreElement | undefined) {
    if (!target || syncing) return;
    syncing = true;
    target.scrollTop = source.scrollTop;
    target.scrollLeft = source.scrollLeft;
    syncing = false;
  }
</script>

<div class="backdrop" role="presentation" onclick={onClose}>
  <div
    class="dialog"
    role="dialog"
    aria-labelledby="diff-title"
    tabindex="-1"
    onclick={(event) => event.stopPropagation()}
    onkeydown={(event) => {
      if (event.key === "Escape") onClose();
    }}
  >
    <header>
      <span class="dialog-title"><GitCompare size={16} /><h2 id="diff-title">{name}</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onClose}><X size={14} /></button>
    </header>
    <div class="columns">
      <section>
        <h3>HEAD</h3>
        <pre
          bind:this={left}
          onscroll={() => {
            if (left) sync(left, right);
          }}>{before || "No committed version"}</pre>
      </section>
      <section>
        <h3>Working copy</h3>
        <pre
          bind:this={right}
          onscroll={() => {
            if (right) sync(right, left);
          }}>{after}</pre>
      </section>
    </div>
  </div>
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
    width: min(960px, calc(100vw - 32px));
    height: min(640px, calc(100vh - 32px));
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 16px;
    background: var(--panel);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  header,
  .columns {
    display: flex;
    gap: 12px;
  }

  header {
    align-items: center;
    justify-content: space-between;
  }

  h2,
  h3 {
    margin: 0;
  }

  h3 {
    font-size: 12px;
    color: var(--muted);
  }

  .columns {
    flex: 1;
    min-height: 0;
  }

  section {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  pre {
    flex: 1;
    margin: 0;
    overflow: auto;
    padding: 8px;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 4px;
    white-space: pre;
  }

  button:not(.icon-button) {
    border: 1px solid var(--border);
    background: var(--hover);
    color: inherit;
    border-radius: 4px;
    padding: 4px 8px;
    cursor: pointer;
  }
</style>
