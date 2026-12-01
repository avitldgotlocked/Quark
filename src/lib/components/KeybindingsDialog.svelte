<script lang="ts">
  import Keyboard from "@lucide/svelte/icons/keyboard";
  import X from "@lucide/svelte/icons/x";
  import { defaultBindings, normalizeChord } from "$lib/keybindings";

  let {
    bindings,
    onChange,
    onClose,
  }: {
    bindings: Record<string, string>;
    onChange: (command: string, chord: string | null) => void;
    onClose: () => void;
  } = $props();

  let recording = $state<string | null>(null);
  let query = $state("");
  let commands = $derived(
    Object.keys(defaultBindings).filter((command) => command.toLowerCase().includes(query.trim().toLowerCase())),
  );

  function onKeydown(event: KeyboardEvent) {
    if (!recording) {
      if (event.key === "Escape") onClose();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      recording = null;
      return;
    }
    const chord = normalizeChord(
      [
        ...(event.ctrlKey || event.metaKey ? ["Ctrl"] : []),
        ...(event.shiftKey ? ["Shift"] : []),
        ...(event.altKey ? ["Alt"] : []),
        event.key.length === 1 ? event.key.toUpperCase() : event.key,
      ].join("+"),
    );
    if (!chord || event.key === "Control" || event.key === "Shift" || event.key === "Alt") return;
    onChange(recording, chord);
    recording = null;
  }
</script>

<div class="backdrop" role="presentation" onclick={onClose}>
  <div
    class="dialog"
    role="dialog"
    tabindex="-1"
    aria-labelledby="keys-title"
    onclick={(event) => event.stopPropagation()}
    onkeydown={onKeydown}
  >
    <header>
      <span class="dialog-title"><Keyboard size={16} /><h2 id="keys-title">Keyboard Shortcuts</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onClose}><X size={14} /></button>
    </header>
    <input bind:value={query} placeholder="Filter commands" aria-label="Filter commands" />
    <div class="results">
      {#each commands as command (command)}
        <div class="key-row">
          <span>{command}</span>
          <button type="button" onclick={() => (recording = command)}>
            {recording === command ? "Press a key" : bindings[command] ?? defaultBindings[command]}
          </button>
          <button type="button" onclick={() => onChange(command, null)}>Reset</button>
        </div>
      {/each}
    </div>
  </div>
</div>

<style>
  .key-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 8px;
    align-items: center;
    margin-bottom: 6px;
  }
</style>
