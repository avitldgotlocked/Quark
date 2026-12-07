<script lang="ts">
  import { onMount } from "svelte";
  import { setDiagnostics } from "@codemirror/lint";
  import { forceParsing } from "@codemirror/language";
  import { EditorView } from "codemirror";
  import { Compartment, EditorState, type Extension } from "@codemirror/state";
  import type { LspDiagnostic } from "$lib/api";
  import { sameDiagnostics, underlineDiagnostics } from "$lib/editor/diagnostics";
  import { restoreCursor, revealLine } from "$lib/editor/commands";
  import { blameExtension } from "$lib/editor/blame";
  import { breakpointExtension } from "$lib/editor/breakpoints";
  import { emmetKeymap } from "$lib/editor/emmet";
  import { lspExtension } from "$lib/editor/lsp";
  import { editorAppearance, editorTabKeymap } from "$lib/editor/keymap";
  import { minimapExtension } from "$lib/editor/minimap";
  import { editorSetup } from "$lib/editor/setup";
  import { snippetExtension, snippetLanguage } from "$lib/editor/snippets";
  import { editorChrome, type ThemeColors } from "$lib/theme";

  let {
    path,
    content,
    language,
    languageId,
    serverLanguage = null,
    keymap,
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
  }: {
    path: string;
    content: string;
    language: Extension;
    languageId: string;
    serverLanguage?: string | null;
    keymap: Extension;
    blame?: string;
    focused?: boolean;
    syncKey: number;
    cursor?: "start" | "preserve" | "restore" | "line";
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
    onReady: (view: EditorView) => void;
    onFocus: () => void;
  } = $props();

  let host: HTMLDivElement | undefined;
  let ready = $state(0);
  let view: EditorView | undefined;
  let lastSync = -1;
  let lastPath = "";
  let shownDiagnostics: ReturnType<typeof underlineDiagnostics> = [];
  let applying = false;
  const languageCompartment = new Compartment();
  const appearanceCompartment = new Compartment();
  const themeCompartment = new Compartment();
  const minimapCompartment = new Compartment();
  const toolsCompartment = new Compartment();
  const readOnlyCompartment = new Compartment();
  const breakpointCompartment = new Compartment();
  const breakpointToggle = { fn: (_line: number) => {} };
  const handlers = {
    onchange: (_value: string) => {},
    onCursor: (_head: number, _scrollTop: number, _line: number, _column: number, _firstVisible: number) => {},
    onReady: (_view: EditorView) => {},
    onFocus: () => {},
  };

  $effect(() => {
    breakpointToggle.fn = onToggleBreakpoint;
  });

  $effect(() => {
    handlers.onchange = onchange;
    handlers.onCursor = onCursor;
    handlers.onReady = onReady;
    handlers.onFocus = onFocus;
  });

  onMount(() => {
    if (!host) return;
    handlers.onchange = onchange;
    handlers.onCursor = onCursor;
    handlers.onReady = onReady;
    handlers.onFocus = onFocus;
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: content,
        extensions: [
          editorTabKeymap(),
          snippetExtension(),
          editorSetup(),
          toolsCompartment.of([]),
          themeCompartment.of(editorChrome(theme)),
          appearanceCompartment.of(
            editorAppearance(fontSize, tabSize, wordWrap, useTabs, fontFamily, showWhitespace, showRuler, rulerColumn),
          ),
          readOnlyCompartment.of(EditorState.readOnly.of(readOnly)),
          breakpointCompartment.of([]),
          minimapCompartment.of(minimap ? minimapExtension() : []),
          languageCompartment.of(language),
          EditorView.updateListener.of((update) => {
            if (applying) return;
            if (update.docChanged) handlers.onchange(update.state.doc.toString());
            if (update.selectionSet || update.docChanged || update.geometryChanged) reportCursor(update.view);
          }),
        ],
      }),
    });
    view.scrollDOM.addEventListener("scroll", onScroll);
    lastSync = syncKey;
    lastPath = path;
    placeCursor(view);
    reportCursor(view);
    ready = 1;
    handlers.onReady(view);
    if (focused) view.focus();
    return () => {
      ready = 0;
      lastSync = -1;
      view?.scrollDOM.removeEventListener("scroll", onScroll);
      view?.destroy();
      view = undefined;
    };
  });

  function reportCursor(editor: EditorView) {
    const head = editor.state.selection.main.head;
    const line = editor.state.doc.lineAt(head);
    const top = editor.lineBlockAt(editor.viewport.from);
    const firstVisible = editor.state.doc.lineAt(top.from).number;
    handlers.onCursor(head, editor.scrollDOM.scrollTop, line.number, head - line.from + 1, firstVisible);
  }

  function onScroll() {
    if (!view || applying) return;
    reportCursor(view);
  }

  function placeCursor(editor: EditorView) {
    if (cursor === "restore") restoreCursor(editor, cursorHead, scrollTop);
    else if (cursor === "line") revealLine(editor, cursorLine);
    else if (cursor === "start") editor.dispatch({ selection: { anchor: 0 } });
  }

  $effect(() => {
    const extension = editorAppearance(
      fontSize,
      tabSize,
      wordWrap,
      useTabs,
      fontFamily,
      showWhitespace,
      showRuler,
      rulerColumn,
    );
    const chrome = editorChrome(theme);
    const map = minimap ? minimapExtension() : [];
    const locked = EditorState.readOnly.of(readOnly);
    if (!ready || !view) return;
    view.dispatch({
      effects: [
        appearanceCompartment.reconfigure(extension),
        themeCompartment.reconfigure(chrome),
        minimapCompartment.reconfigure(map),
        readOnlyCompartment.reconfigure(locked),
      ],
    });
  });

  $effect(() => {
    const lang = language;
    if (!ready || !view) return;
    view.dispatch({ effects: languageCompartment.reconfigure(lang) });
  });

  $effect(() => {
    const doc = content;
    const key = syncKey;
    const currentPath = path;
    const mode = cursor;
    if (!ready || !view) return;
    const sameDoc = view.state.doc.toString() === doc;
    if (key === lastSync && currentPath === lastPath && sameDoc) return;
    applying = true;
    if (!sameDoc) {
      const anchor = mode === "preserve" ? Math.min(view.state.selection.main.head, doc.length) : 0;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: doc },
        selection: mode === "preserve" ? { anchor } : undefined,
      });
    }
    if (mode !== "preserve") placeCursor(view);
    applying = false;
    lastSync = key;
    lastPath = currentPath;
    handlers.onReady(view);
    if (focused) view.focus();
  });

  $effect(() => {
    const tools = [
      keymap,
      emmetKeymap(languageId),
      lspExtension(path, serverLanguage),
      snippetLanguage.of(languageId),
      blameExtension(blame),
    ];
    if (!ready || !view) return;
    view.dispatch({ effects: toolsCompartment.reconfigure(tools) });
  });

  $effect(() => {
    const lines = breakpointLines;
    const stopped = stoppedLine;
    if (!ready || !view) return;
    view.dispatch({
      effects: breakpointCompartment.reconfigure(breakpointExtension(lines, stopped, (line) => breakpointToggle.fn(line))),
    });
  });

  $effect(() => {
    const items = diagnostics;
    content;
    if (!ready || !view) {
      shownDiagnostics = [];
      return;
    }
    if (view.state.doc.length < 200_000) forceParsing(view, view.state.doc.length, 20);
    const marks = underlineDiagnostics(view.state, items);
    if (sameDiagnostics(shownDiagnostics, marks)) return;
    shownDiagnostics = marks;
    view.dispatch(setDiagnostics(view.state, marks));
  });
</script>

<div class="editor-host" bind:this={host} onfocusin={() => handlers.onFocus()}></div>

<style>
  .editor-host {
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }

  .editor-host :global(.cm-editor) {
    height: 100%;
    position: relative;
  }

  .editor-host :global(.cm-bracket-0) {
    color: #d19a66;
  }

  .editor-host :global(.cm-bracket-1) {
    color: #c678dd;
  }

  .editor-host :global(.cm-bracket-2) {
    color: #61afef;
  }

  .editor-host :global(.cm-bracket-3) {
    color: #98c379;
  }

  .editor-host :global(.cm-indent-guide) {
    display: inline-block;
    width: 0;
    border-left: 1px solid var(--border);
    pointer-events: none;
  }

  .editor-host :global(.cm-blame) {
    display: inline-block;
    width: 0;
    overflow: visible;
    vertical-align: bottom;
    pointer-events: none;
  }

  .editor-host :global(.cm-blame-label) {
    display: inline-block;
    margin-left: 1.25em;
    white-space: nowrap;
    color: var(--muted);
    font-style: italic;
    pointer-events: none;
    user-select: none;
  }

  .editor-host :global(.cm-inlay) {
    color: var(--muted);
    font-style: italic;
    opacity: 0.85;
  }

  .editor-host :global(.cm-signature) {
    max-width: 480px;
    padding: 4px 8px;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 4px;
  }

  .editor-host :global(.cm-signature strong) {
    font-weight: 650;
  }

  .editor-host :global(.cm-lintRange) {
    background-image: none;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .editor-host :global(.cm-lintRange-error) {
    text-decoration: underline wavy var(--error);
  }

  .editor-host :global(.cm-lintRange-warning) {
    text-decoration: underline wavy var(--dirty);
  }

  .editor-host :global(.cm-lintRange-info),
  .editor-host :global(.cm-lintRange-hint) {
    text-decoration: underline wavy var(--muted);
  }

  .editor-host :global(.cm-tooltip-lint) {
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 4px;
  }

  .editor-host :global(.cm-diagnostic-error) {
    border-left: 3px solid var(--error);
  }

  .editor-host :global(.cm-diagnostic-warning) {
    border-left: 3px solid var(--dirty);
  }

  .editor-host :global(.cm-lsp-hover) {
    max-width: 420px;
    padding: 6px 8px;
    white-space: pre-wrap;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
  }

  .editor-host :global(.cm-breakpoint-gutter) {
    width: 14px;
    cursor: pointer;
  }

  .editor-host :global(.cm-breakpoint-dot),
  .editor-host :global(.cm-debug-stop) {
    display: block;
    width: 8px;
    height: 8px;
    margin: 5px auto 0;
    border-radius: 50%;
    background: var(--error);
  }

  .editor-host :global(.cm-debug-stop) {
    border-radius: 1px;
  }

  .editor-host :global(.cm-debug-line) {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
  }

  .editor-host :global(.cm-minimap) {
    position: absolute;
    top: 0;
    right: 0;
    z-index: 4;
    background: color-mix(in srgb, var(--panel) 88%, transparent);
  }
</style>
