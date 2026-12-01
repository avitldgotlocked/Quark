<script lang="ts">
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  let {
    name,
    onChoose,
  }: {
    name: string;
    onChoose: (choice: "reload" | "keep") => void;
  } = $props();
</script>

<div class="backdrop" role="presentation">
  <div class="dialog" role="dialog" tabindex="-1" aria-labelledby="reload-title">
    <header>
      <span class="dialog-title"><RefreshCw size={16} /><h2 id="reload-title">File changed</h2></span>
    </header>
    <p>{name} changed on disk.</p>
    <div class="dialog-actions">
      <button type="button" class="primary" onclick={() => onChoose("reload")}>Reload</button>
      <button type="button" onclick={() => onChoose("keep")}>Keep</button>
    </div>
  </div>
</div>
