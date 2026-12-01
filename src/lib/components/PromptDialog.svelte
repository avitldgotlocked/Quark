<script lang="ts">
  import Save from "@lucide/svelte/icons/save";
  let {
    title,
    message,
    onChoose,
  }: {
    title: string;
    message: string;
    onChoose: (choice: "save" | "discard" | "cancel") => void;
  } = $props();
</script>

<div class="backdrop" role="presentation">
  <div class="dialog" role="dialog" tabindex="-1" aria-labelledby="prompt-title">
    <header>
      <span class="dialog-title"><Save size={16} /><h2 id="prompt-title">{title}</h2></span>
    </header>
    <p>{message}</p>
    <div class="dialog-actions">
      <button type="button" class="primary" onclick={() => onChoose("save")}>Save</button>
      <button type="button" onclick={() => onChoose("discard")}>Don't Save</button>
      <span></span>
      <button type="button" onclick={() => onChoose("cancel")}>Cancel</button>
    </div>
  </div>
</div>
