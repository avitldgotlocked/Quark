<script lang="ts">
  import SettingsIcon from "@lucide/svelte/icons/settings";
  import X from "@lucide/svelte/icons/x";
  import type { Settings, ShellChoice } from "$lib/settings";
  import { shellChoices, shellLabel } from "$lib/settings";

  let {
    settings,
    themes,
    onChange,
    onClose,
  }: {
    settings: Settings;
    themes: { id: string; name: string }[];
    onChange: (next: Settings) => void;
    onClose: () => void;
  } = $props();

  function patch(partial: Partial<Settings>) {
    onChange({ ...settings, ...partial });
  }
</script>

<div class="backdrop" role="presentation" onclick={onClose}>
  <div
    class="dialog"
    role="dialog"
    aria-labelledby="settings-title"
    tabindex="-1"
    onclick={(event) => event.stopPropagation()}
    onkeydown={(event) => {
      if (event.key === "Escape") onClose();
    }}
  >
    <header>
      <span class="dialog-title"><SettingsIcon size={16} /><h2 id="settings-title">Settings</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onClose}><X size={14} /></button>
    </header>

    <label>
      Theme
      <select
        value={settings.theme}
        onchange={(event) => patch({ theme: event.currentTarget.value })}
      >
        {#each themes as theme (theme.id)}
          <option value={theme.id}>{theme.name}</option>
        {/each}
      </select>
    </label>

    <label>
      Font size
      <input
        type="range"
        min="10"
        max="32"
        value={settings.fontSize}
        oninput={(event) => patch({ fontSize: Number(event.currentTarget.value) })}
      />
      <span>{settings.fontSize}</span>
    </label>

    <label>
      Font family
      <input
        type="text"
        maxlength="80"
        spellcheck="false"
        value={settings.fontFamily}
        onchange={(event) => patch({ fontFamily: event.currentTarget.value })}
      />
    </label>

    <label>
      Tab size
      <select
        value={settings.tabSize}
        onchange={(event) => patch({ tabSize: Number(event.currentTarget.value) })}
      >
        <option value={2}>2</option>
        <option value={4}>4</option>
        <option value={8}>8</option>
      </select>
    </label>

    <label class="check">
      <input
        type="checkbox"
        checked={settings.wordWrap}
        onchange={(event) => patch({ wordWrap: event.currentTarget.checked })}
      />
      Word wrap
    </label>

    <label class="check">
      <input
        type="checkbox"
        checked={settings.formatOnSave}
        onchange={(event) => patch({ formatOnSave: event.currentTarget.checked })}
      />
      Format on save
    </label>

    <label class="check">
      <input
        type="checkbox"
        checked={settings.formatOnType}
        onchange={(event) => patch({ formatOnType: event.currentTarget.checked })}
      />
      Format on type
    </label>

    <label class="check">
      <input
        type="checkbox"
        checked={settings.autoSave}
        onchange={(event) => patch({ autoSave: event.currentTarget.checked })}
      />
      Autosave
    </label>

    <label class="check">
      <input
        type="checkbox"
        checked={settings.showWhitespace}
        onchange={(event) => patch({ showWhitespace: event.currentTarget.checked })}
      />
      Show whitespace
    </label>

    <label class="check">
      <input
        type="checkbox"
        checked={settings.showRuler}
        onchange={(event) => patch({ showRuler: event.currentTarget.checked })}
      />
      Show ruler
    </label>

    <label>
      Ruler column
      <input
        type="number"
        min="40"
        max="200"
        value={settings.rulerColumn}
        onchange={(event) => patch({ rulerColumn: Number(event.currentTarget.value) })}
      />
    </label>

    <label class="check">
      <input
        type="checkbox"
        checked={settings.minimap}
        onchange={(event) => patch({ minimap: event.currentTarget.checked })}
      />
      Minimap
    </label>

    <label class="check">
      <input
        type="checkbox"
        checked={settings.showExplorer}
        onchange={(event) => patch({ showExplorer: event.currentTarget.checked })}
      />
      Show explorer
    </label>

    <label>
      Side bar
      <select
        value={settings.sidebarSide}
        onchange={(event) => patch({ sidebarSide: event.currentTarget.value === "right" ? "right" : "left" })}
      >
        <option value="left">Left</option>
        <option value="right">Right</option>
      </select>
    </label>

    <label class="check">
      <input
        type="checkbox"
        checked={settings.showTerminal}
        onchange={(event) => patch({ showTerminal: event.currentTarget.checked })}
      />
      Show terminal
    </label>

    <label>
      Terminal shell
      <select
        value={settings.shell}
        onchange={(event) => patch({ shell: event.currentTarget.value as ShellChoice })}
      >
        {#each shellChoices() as choice (choice)}
          <option value={choice}>{shellLabel(choice)}</option>
        {/each}
      </select>
    </label>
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
    width: min(420px, calc(100vw - 32px));
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px;
    background: var(--panel);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: 16px;
    color: var(--text);
  }

  label {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  label.check {
    gap: 8px;
  }

  input[type="range"] {
    flex: 1;
  }

  select,
  button:not(.icon-button),
  input[type="number"],
  input[type="text"] {
    border: 1px solid var(--border);
    background: var(--hover);
    color: inherit;
    border-radius: 4px;
    padding: 4px 8px;
  }

  input[type="number"],
  input[type="text"] {
    flex: 1;
    min-width: 0;
  }

  button {
    cursor: pointer;
  }
</style>
