<script lang="ts">
  import FileText from "@lucide/svelte/icons/file-text";
  import X from "@lucide/svelte/icons/x";
  let {
    title,
    text,
    onClose,
  }: {
    title: string;
    text: string;
    onClose: () => void;
  } = $props();
</script>

<div class="backdrop" role="presentation" onclick={onClose}>
  <div
    class="dialog"
    role="dialog"
    tabindex="-1"
    aria-labelledby="text-dialog-title"
    onclick={(event) => event.stopPropagation()}
    onkeydown={(event) => {
      if (event.key === "Escape") onClose();
    }}
  >
    <header>
      <span class="dialog-title"><FileText size={16} /><h2 id="text-dialog-title">{title}</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onClose}><X size={14} /></button>
    </header>
    <pre class="diff">{text || "No changes."}</pre>
  </div>
</div>

<style>
  .diff {
    margin: 0;
    max-height: 420px;
    overflow: auto;
    white-space: pre-wrap;
    font-family: Consolas, ui-monospace, monospace;
  }
</style>
