<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import X from "@lucide/svelte/icons/x";
  import { onMount } from "svelte";
  import { errorMessage, terminalOpen, terminalWrite } from "$lib/api";
  import type { ShellChoice } from "$lib/settings";
  import { shellLabel } from "$lib/settings";
  import type { ThemeColors } from "$lib/theme";
  import { ensureTerminalEvents } from "$lib/terminalEvents";
  import TerminalView from "./TerminalView.svelte";

  type Session = { id: number; title: string };

  let {
    shell,
    cwd,
    visible,
    theme,
    fontFamily,
    onReady,
    onError,
    onOpenLocation = () => {},
  }: {
    shell: ShellChoice;
    cwd: string | null;
    visible: boolean;
    theme: ThemeColors;
    fontFamily: string;
    onReady: (api: { open: () => void; closeActive: () => void; run: (line: string) => Promise<void> }) => void;
    onError: (message: string) => void;
    onOpenLocation?: (path: string, line: number) => void;
  } = $props();

  let sessions = $state<Session[]>([]);
  let activeId = $state<number | null>(null);
  let opening = false;

  function shellTitle(choice: ShellChoice): string {
    return shellLabel(choice);
  }

  async function open() {
    if (opening) return;
    opening = true;
    try {
      await ensureTerminalEvents();
      const opened = await terminalOpen(shell, cwd);
      const title = `${shellTitle(shell)} ${sessions.length + 1}`;
      sessions = [...sessions, { id: opened.id, title }];
      activeId = opened.id;
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      opening = false;
    }
  }

  async function run(line: string) {
    if (activeId === null) await open();
    const id = activeId;
    if (id === null) return;
    await terminalWrite(id, line);
  }

  function closeActive() {
    if (activeId === null) return;
    close(activeId);
  }

  function close(id: number) {
    const index = sessions.findIndex((session) => session.id === id);
    if (index === -1) return;
    const remaining = sessions.filter((session) => session.id !== id);
    sessions = remaining;
    if (activeId === id) {
      const next = remaining[index] ?? remaining[index - 1];
      activeId = next?.id ?? null;
    }
  }

  onMount(() => {
    onReady({ open: () => void open(), closeActive, run });
  });
</script>

<div class="terminal">
  <div class="term-tabs">
    {#each sessions as session (session.id)}
      <div class="term-tab" class:active={session.id === activeId}>
        <button type="button" onclick={() => (activeId = session.id)}>{session.title}</button>
        <button type="button" aria-label={`Close ${session.title}`} onclick={() => close(session.id)}>
          <X size={12} />
        </button>
      </div>
    {/each}
    <button type="button" class="add" title="New Terminal" onclick={() => void open()}>
      <Plus size={14} />
    </button>
  </div>
  <div class="term-body">
    {#if sessions.length === 0}
      <div class="hint">
        <SquareTerminal size={14} />
        <span>No terminal is open.</span>
        <button type="button" class="ui-button" onclick={() => void open()}><Plus size={14} /> New Terminal</button>
      </div>
    {/if}
    {#each sessions as session (session.id)}
      <TerminalView id={session.id} active={session.id === activeId} {visible} {theme} {fontFamily} {onOpenLocation} />
    {/each}
  </div>
</div>

<style>
  .terminal {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    min-width: 0;
  }

  .term-tabs {
    display: flex;
    align-items: center;
    gap: 2px;
    flex: none;
    min-height: 32px;
    padding: 0 6px;
    overflow-x: auto;
  }

  .term-tab {
    display: flex;
    align-items: center;
    height: 24px;
    border-radius: var(--radius-sm);
    color: var(--muted);
  }

  .term-tab:hover {
    color: var(--fg);
  }

  .term-tab.active {
    background: var(--hover);
    color: var(--text);
  }

  .term-tab button,
  .add {
    border: 0;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  .term-tab button {
    display: grid;
    place-items: center;
    height: 100%;
    font-size: 12px;
  }

  .term-tab button:first-child {
    padding: 0 4px 0 10px;
  }

  .term-tab button:last-child {
    width: 22px;
    border-radius: var(--radius-sm);
    opacity: 0.6;
  }

  .term-tab button:last-child:hover {
    opacity: 1;
  }

  .add {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: var(--radius-sm);
    color: var(--muted);
  }

  .add:hover {
    background: var(--hover);
    color: var(--text);
  }

  .term-body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--editor-bg);
  }

  .hint {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    padding: 8px 6px;
    color: var(--muted);
  }

  .hint .ui-button {
    margin-left: 4px;
  }
</style>
