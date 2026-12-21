<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import Code from "@lucide/svelte/icons/code";
  import LayoutPanelLeft from "@lucide/svelte/icons/layout-panel-left";
  import Palette from "@lucide/svelte/icons/palette";
  import SettingsIcon from "@lucide/svelte/icons/settings";
  import X from "@lucide/svelte/icons/x";
  import type { Settings, ShellChoice } from "$lib/settings";
  import { shellChoices, shellLabel } from "$lib/settings";

  type ThemeChoice = {
    id: string;
    name: string;
    preview?: { chrome: string; editor: string; accent: string; text: string };
  };

  type Toggle = "wordWrap" | "formatOnSave" | "formatOnType" | "autoSave" | "showWhitespace" | "showRuler" | "minimap" | "showExplorer" | "showTerminal";

  let {
    settings,
    themes,
    onChange,
    onClose,
  }: {
    settings: Settings;
    themes: ThemeChoice[];
    onChange: (next: Settings) => void;
    onClose: () => void;
  } = $props();

  function patch(partial: Partial<Settings>) {
    onChange({ ...settings, ...partial });
  }

  const editorToggles: { key: Toggle; label: string; detail?: string }[] = [
    { key: "wordWrap", label: "Word wrap", detail: "Wrap long lines to the window width" },
    { key: "autoSave", label: "Autosave", detail: "Save files shortly after you stop typing" },
    { key: "formatOnSave", label: "Format on save" },
    { key: "formatOnType", label: "Format on type" },
    { key: "showWhitespace", label: "Show whitespace" },
    { key: "minimap", label: "Minimap" },
    { key: "showRuler", label: "Show ruler" },
  ];

  const layoutToggles: { key: Toggle; label: string }[] = [
    { key: "showExplorer", label: "Show side bar" },
    { key: "showTerminal", label: "Show panel" },
  ];
</script>

{#snippet toggle(key: Toggle, label: string, detail?: string)}
  <label class="row">
    <span class="row-text">
      <span>{label}</span>
      {#if detail}<small>{detail}</small>{/if}
    </span>
    <input
      class="switch"
      type="checkbox"
      role="switch"
      checked={settings[key]}
      onchange={(event) => patch({ [key]: event.currentTarget.checked } as Partial<Settings>)}
    />
  </label>
{/snippet}

<div class="backdrop" role="presentation" onclick={onClose}>
  <div
    class="dialog settings"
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

    <div class="body">
      <section>
        <h3><Palette size={14} /> Appearance</h3>
        <div class="themes" role="radiogroup" aria-label="Theme">
          {#each themes as theme (theme.id)}
            <button
              type="button"
              class="theme"
              role="radio"
              aria-checked={settings.theme === theme.id}
              onclick={() => patch({ theme: theme.id })}
            >
              <span
                class="swatch"
                style:--sw-chrome={theme.preview?.chrome ?? "var(--panel)"}
                style:--sw-editor={theme.preview?.editor ?? "var(--editor-bg)"}
                style:--sw-accent={theme.preview?.accent ?? "var(--accent)"}
                style:--sw-text={theme.preview?.text ?? "var(--fg)"}
              >
                <span class="sw-sheet">
                  <span class="sw-line accent"></span>
                  <span class="sw-line"></span>
                  <span class="sw-line short"></span>
                </span>
              </span>
              <span class="theme-name">
                {theme.name}
                {#if settings.theme === theme.id}<Check size={13} />{/if}
              </span>
            </button>
          {/each}
        </div>

        <label class="row">
          <span class="row-text">Font size</span>
          <span class="range">
            <input
              type="range"
              min="10"
              max="32"
              value={settings.fontSize}
              oninput={(event) => patch({ fontSize: Number(event.currentTarget.value) })}
            />
            <output>{settings.fontSize}px</output>
          </span>
        </label>

        <label class="row stacked">
          <span class="row-text">Font family</span>
          <input
            type="text"
            maxlength="80"
            spellcheck="false"
            value={settings.fontFamily}
            onchange={(event) => patch({ fontFamily: event.currentTarget.value })}
          />
        </label>
      </section>

      <section>
        <h3><Code size={14} /> Editor</h3>
        <label class="row">
          <span class="row-text">Tab size</span>
          <select
            value={settings.tabSize}
            onchange={(event) => patch({ tabSize: Number(event.currentTarget.value) })}
          >
            <option value={2}>2 spaces</option>
            <option value={4}>4 spaces</option>
            <option value={8}>8 spaces</option>
          </select>
        </label>
        {#each editorToggles as item (item.key)}
          {@render toggle(item.key, item.label, item.detail)}
        {/each}
        {#if settings.showRuler}
          <label class="row">
            <span class="row-text">Ruler column</span>
            <input
              class="narrow"
              type="number"
              min="40"
              max="200"
              value={settings.rulerColumn}
              onchange={(event) => patch({ rulerColumn: Number(event.currentTarget.value) })}
            />
          </label>
        {/if}
      </section>

      <section>
        <h3><LayoutPanelLeft size={14} /> Layout</h3>
        {#each layoutToggles as item (item.key)}
          {@render toggle(item.key, item.label)}
        {/each}
        <div class="row">
          <span class="row-text">Side bar position</span>
          <div class="segmented" role="radiogroup" aria-label="Side bar position">
            <button type="button" role="radio" aria-checked={settings.sidebarSide === "left"} onclick={() => patch({ sidebarSide: "left" })}>Left</button>
            <button type="button" role="radio" aria-checked={settings.sidebarSide === "right"} onclick={() => patch({ sidebarSide: "right" })}>Right</button>
          </div>
        </div>
        <label class="row">
          <span class="row-text">Terminal shell</span>
          <select
            value={settings.shell}
            onchange={(event) => patch({ shell: event.currentTarget.value as ShellChoice })}
          >
            {#each shellChoices() as choice (choice)}
              <option value={choice}>{shellLabel(choice)}</option>
            {/each}
          </select>
        </label>
      </section>
    </div>
  </div>
</div>

<style>
  .settings {
    width: min(560px, calc(100vw - 32px));
    padding: 18px 0 0;
    gap: 6px;
  }

  .settings header {
    padding: 0 18px;
  }

  .body {
    overflow: auto;
    min-height: 0;
    padding: 0 18px 18px;
  }

  section {
    display: flex;
    flex-direction: column;
    padding: 12px 0 8px;
  }

  section + section {
    border-top: 1px solid var(--line);
  }

  h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
  }

  h3 > :global(svg) {
    color: var(--muted);
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 40px;
    padding: 4px 0;
    cursor: default;
  }

  label.row {
    cursor: pointer;
  }

  .row.stacked {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }

  .row-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: var(--fg);
  }

  .row-text small {
    color: var(--muted);
    font-size: 12px;
  }

  .row select {
    min-width: 160px;
  }

  .narrow {
    width: 90px;
  }

  .range {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 220px;
  }

  .range input {
    flex: 1;
  }

  output {
    min-width: 3.5em;
    color: var(--muted);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .themes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 10px;
    margin-bottom: 8px;
  }

  .dialog .theme {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    height: auto;
    padding: 6px 6px 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: transparent;
    text-align: left;
  }

  .dialog .theme:hover:not(:disabled) {
    background: var(--hover);
  }

  .dialog .theme[aria-checked="true"] {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }

  .swatch {
    display: flex;
    height: 64px;
    padding: 8px 8px 0 18px;
    border-radius: 5px;
    background: var(--sw-chrome);
    overflow: hidden;
  }

  .sw-sheet {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    border-radius: 5px 5px 0 0;
    background: var(--sw-editor);
  }

  .sw-line {
    height: 4px;
    width: 80%;
    border-radius: 2px;
    background: var(--sw-text);
    opacity: 0.55;
  }

  .sw-line.accent {
    width: 45%;
    background: var(--sw-accent);
    opacity: 1;
  }

  .sw-line.short {
    width: 55%;
  }

  .theme-name {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 0 4px;
    color: var(--text);
  }

  .theme-name > :global(svg) {
    color: var(--accent);
  }

  .segmented {
    display: inline-flex;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--editor-bg);
  }

  .dialog .segmented button {
    height: 26px;
    padding: 0 14px;
    border-radius: var(--radius-sm);
    color: var(--muted);
  }

  .dialog .segmented button[aria-checked="true"] {
    background: var(--hover);
    color: var(--text);
  }

  .dialog .switch {
    appearance: none;
    position: relative;
    flex: none;
    width: 34px;
    height: 20px;
    margin: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--muted) 45%, transparent);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .dialog .switch::after {
    content: "";
    position: absolute;
    top: 3px;
    left: 3px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 2px rgb(0 0 0 / 30%);
    transition: transform 140ms ease;
  }

  .dialog .switch:checked {
    background: var(--accent);
  }

  .dialog .switch:checked::after {
    transform: translateX(14px);
  }

  .dialog .switch:focus-visible {
    outline: 2px solid var(--accent-ring);
    outline-offset: 2px;
  }
</style>
