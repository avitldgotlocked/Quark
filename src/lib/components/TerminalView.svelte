<script lang="ts">
  import { findLocations } from "$lib/debug/locations";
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
    onOpenLocation = () => {},
  }: {
    id: number;
    active: boolean;
    visible: boolean;
    theme: ThemeColors;
    fontFamily?: string;
    onOpenLocation?: (path: string, line: number) => void;
  } = $props();

  let host: HTMLDivElement | undefined;
  let term: Terminal | undefined;
  let fit: FitAddon | undefined;
  let fitted = { rows: 0, cols: 0 };
  const openLocation = { fn: (_path: string, _line: number) => {} };

  $effect(() => {
    openLocation.fn = onOpenLocation;
  });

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
    term.registerLinkProvider({
      provideLinks(bufferLineNumber, callback) {
        const row = term?.buffer.active.getLine(bufferLineNumber - 1);
        if (!row) {
          callback(undefined);
          return;
        }
        const text = row.translateToString(true);
        const links = findLocations(text).map((location) => ({
          range: {
            start: { x: location.start + 1, y: bufferLineNumber },
            end: { x: location.end + 1, y: bufferLineNumber },
          },
          text: location.path,
          activate() {
            openLocation.fn(location.path, location.line);
          },
        }));
        callback(links);
      },
    });
    term.onData((data) => {
      void terminalWrite(id, data);
    });
    const unsubscribe = subscribeTerminal(id, (bytes) => term?.write(bytes));
    const unsubscribeExit = subscribeTerminalExit(id, () => {
      term?.write("\r\n[process exited]\r\n");
    });
    refit();
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refit);
    });
    observer.observe(host);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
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

<div class="term-host" class:hidden={!active}>
  <div class="term-mount" style:background={theme.terminal.background} bind:this={host}></div>
</div>

<style>
  .term-host {
    display: flex;
    flex: 1;
    min-height: 0;
    min-width: 0;
    padding: 4px 8px 8px;
  }

  .term-mount {
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }

  .hidden {
    display: none;
  }

  .term-host :global(.xterm) {
    height: 100%;
  }

  .term-mount :global(.xterm-viewport) {
    background-color: transparent !important;
  }
</style>
