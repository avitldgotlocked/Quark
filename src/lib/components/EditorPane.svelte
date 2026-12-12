<script lang="ts">
  import { onMount } from "svelte";
  import type { LspDiagnostic } from "$lib/api";
  import { EngineView, type EngineCursor, type EngineHandlers } from "$lib/engine/view";
  import type { Tokenizer } from "$lib/engine/stream";
  import type { ThemeColors } from "$lib/theme";

  let {
    path,
    content,
    languageId,
    tokenizer = null,
    serverLanguage = null,
    bindings,
    blame = "",
    focused = true,
    syncKey,
    cursor = "start",
    cursorHead = 0,
    scrollTop = 0,
    cursorLine = 1,
    fontSize,
    fontFamily,
    tabSize,
    wordWrap,
    useTabs = false,
    minimap = false,
    readOnly = false,
    showWhitespace = false,
    showRuler = false,
    rulerColumn = 80,
    theme,
    diagnostics = [],
    breakpointLines = [],
    stoppedLine = null,
    onToggleBreakpoint = () => {},
    onchange,
    onCursor,
    onReady,
    onFocus,
    onSync = async () => {},
    formatLine = async () => null,
  }: {
    path: string;
    content: string;
    languageId: string;
    tokenizer?: Tokenizer | null;
    serverLanguage?: string | null;
    bindings: Record<string, string>;
    blame?: string;
    focused?: boolean;
    syncKey: number;
    cursor?: EngineCursor;
    cursorHead?: number;
    scrollTop?: number;
    cursorLine?: number;
    fontSize: number;
    fontFamily: string;
    tabSize: number;
    wordWrap: boolean;
    useTabs?: boolean;
    minimap?: boolean;
    readOnly?: boolean;
    showWhitespace?: boolean;
    showRuler?: boolean;
    rulerColumn?: number;
    theme: ThemeColors;
    diagnostics?: LspDiagnostic[];
    breakpointLines?: number[];
    stoppedLine?: number | null;
    onToggleBreakpoint?: (line: number) => void;
    onchange: (value: string) => void;
    onCursor: (head: number, scrollTop: number, line: number, column: number, firstVisible: number) => void;
    onReady: (view: EngineView) => void;
    onFocus: () => void;
    onSync?: () => Promise<void> | void;
    formatLine?: (line: string, previous: string) => string | null | Promise<string | null>;
  } = $props();

  let host: HTMLDivElement | undefined = $state();
  let view: EngineView | undefined;
  let lastSync = -1;
  let lastPath = "";

  const handlers: EngineHandlers = {
    onChange: (value) => handlersRef.onChange(value),
    onCursor: (head, scroll, line, column, first) => handlersRef.onCursor(head, scroll, line, column, first),
    onFocus: () => handlersRef.onFocus(),
    onToggleBreakpoint: (line) => handlersRef.onToggleBreakpoint(line),
    onSync: () => handlersRef.onSync?.(),
    formatLine: (line, previous) => handlersRef.formatLine?.(line, previous) ?? null,
  };
  const handlersRef: EngineHandlers = {
    onChange: () => {},
    onCursor: () => {},
    onFocus: () => {},
    onToggleBreakpoint: () => {},
    onSync: async () => {},
    formatLine: async () => null,
  };

  function options() {
    return {
      path,
      languageId,
      serverLanguage,
      tokenizer,
      bindings,
      blame,
      fontSize,
      fontFamily,
      tabSize,
      useTabs,
      wordWrap,
      minimap,
      readOnly,
      showWhitespace,
      showRuler,
      rulerColumn,
      theme,
      diagnostics,
      breakpointLines,
      stoppedLine,
    };
  }

  onMount(() => {
    if (!host) return;
    handlersRef.onChange = onchange;
    handlersRef.onCursor = onCursor;
    handlersRef.onFocus = onFocus;
    handlersRef.onToggleBreakpoint = onToggleBreakpoint;
    handlersRef.onSync = onSync;
    handlersRef.formatLine = formatLine;
    view = new EngineView(host, content, options(), handlers);
    lastSync = syncKey;
    lastPath = path;
    if (cursor === "restore") view.restoreCursor(cursorHead, scrollTop);
    else if (cursor === "line") view.revealLine(cursorLine);
    onReady(view);
    if (focused) view.focus();
    return () => {
      view?.destroy();
      view = undefined;
      lastSync = -1;
    };
  });

  $effect(() => {
    handlersRef.onChange = onchange;
    handlersRef.onCursor = onCursor;
    handlersRef.onFocus = onFocus;
    handlersRef.onToggleBreakpoint = onToggleBreakpoint;
    handlersRef.onSync = onSync;
    handlersRef.formatLine = formatLine;
  });

  $effect(() => {
    const next = options();
    if (!view) return;
    view.setOptions(next);
  });

  $effect(() => {
    const doc = content;
    const key = syncKey;
    const currentPath = path;
    const mode = cursor;
    if (!view) return;
    const sameDoc = view.state.doc.toString() === doc;
    if (key === lastSync && currentPath === lastPath && sameDoc) return;
    view.setText(doc, mode, cursorHead, scrollTop, cursorLine);
    lastSync = key;
    lastPath = currentPath;
    onReady(view);
    if (focused) view.focus();
  });
</script>

<div class="editor-host" bind:this={host}></div>

<style>
  .editor-host {
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }
</style>
