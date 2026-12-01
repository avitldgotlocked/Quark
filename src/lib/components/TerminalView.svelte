<script lang="ts">
  import { FitAddon } from "@xterm/addon-fit";
  import { Terminal } from "@xterm/xterm";
  import { onMount } from "svelte";
  import { terminalClose, terminalResize, terminalWrite } from "$lib/api";
  import { subscribeTerminal, subscribeTerminalExit } from "$lib/terminalEvents";
  import { DEFAULT_FONT_FAMILY } from "$lib/settings";
  import { terminalColors, type ThemeColors } from "$lib/theme";
  import "@xterm/xterm/css/xterm.css";

  let {
    id,
    active,
    visible,
    theme,
    fontFamily = DEFAULT_FONT_FAMILY,
  }: {
    id: number;
    active: boolean;
    visible: boolean;
    theme: ThemeColors;
    fontFamily?: string;
  } = $props();

  let host: HTMLDivElement | undefined;
  let term: Terminal | undefined;
  let fit: FitAddon | undefined;
  let fitted = { rows: 0, cols: 0 };

  function refit() {
    if (!fit || !term || !active || !visible) return;
    fit.fit();
    const dims = fit.proposeDimensions();
    if (!dims || dims.rows < 1 || dims.cols < 1) return;
    if (dims.rows === fitted.rows && dims.cols === fitted.cols) return;
    fitted = { rows: dims.rows, cols: dims.cols };
    void terminalResize(id, dims.rows, dims.cols);
  }

  onMount(() => {
    if (!host) return;
    term = new Terminal({
      fontFamily,
      fontSize: 13,
      cursorBlink: true,
      theme: terminalColors(theme),
    });
    fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    term.onData((data) => {
      void terminalWrite(id, data);
    });
    const unsubscribe = subscribeTerminal(id, (bytes) => term?.write(bytes));
    const unsubscribeExit = subscribeTerminalExit(id, () => {
      term?.write("\r\n[process exited]\r\n");
    });
    refit();
    return () => {
      unsubscribe();
      unsubscribeExit();
      term?.dispose();
      void terminalClose(id).catch(() => {});
    };
  });

  $effect(() => {
    active;
    visible;
    refit();
  });

  $effect(() => {
    const colors = terminalColors(theme);
    if (term) term.options.theme = colors;
  });

  $effect(() => {
    if (!term) return;
    term.options.fontFamily = fontFamily;
    refit();
  });
</script>

<div class="term-host" class:hidden={!active} bind:this={host}></div>

<style>
  .term-host {
    flex: 1;
    min-height: 0;
    min-width: 0;
    padding: 4px 8px 8px;
  }

  .hidden {
    display: none;
  }

  .term-host :global(.xterm) {
    height: 100%;
  }
</style>
