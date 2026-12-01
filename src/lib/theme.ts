import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { oneDark } from "@codemirror/theme-one-dark";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { isExtensionId } from "./ids";

export type TerminalColors = {
  background: string;
  foreground: string;
  cursor: string;
  selection: string;
};

export type ThemeColors = {
  id: string;
  name: string;
  dark: boolean;
  background: string;
  foreground: string;
  muted: string;
  panel: string;
  border: string;
  accent: string;
  hover: string;
  text: string;
  error: string;
  dirty: string;
  scrollbarTrack: string;
  scrollbarThumb: string;
  editorBackground: string;
  editorForeground: string;
  selection: string;
  gutter: string;
  terminal: TerminalColors;
};

const colorFields = [
  "background",
  "foreground",
  "muted",
  "panel",
  "border",
  "accent",
  "hover",
  "text",
  "error",
  "dirty",
  "scrollbarTrack",
  "scrollbarThumb",
  "editorBackground",
  "editorForeground",
  "selection",
  "gutter",
] as const;

export const oneDarkTheme: ThemeColors = {
  id: "one-dark",
  name: "One Dark",
  dark: true,
  background: "#282c34",
  foreground: "#abb2bf",
  muted: "#5c6370",
  panel: "#21252b",
  border: "#181a1f",
  accent: "#61afef",
  hover: "#2c313a",
  text: "#ffffff",
  error: "#e06c75",
  dirty: "#e5c07b",
  scrollbarTrack: "#21252b",
  scrollbarThumb: "#4b5263",
  editorBackground: "#282c34",
  editorForeground: "#abb2bf",
  selection: "#3e4451",
  gutter: "#21252b",
  terminal: {
    background: "#282c34",
    foreground: "#abb2bf",
    cursor: "#528bff",
    selection: "#3e4451",
  },
};

export const lightTheme: ThemeColors = {
  id: "light",
  name: "Light",
  dark: false,
  background: "#ffffff",
  foreground: "#383a42",
  muted: "#6b6f76",
  panel: "#f3f3f3",
  border: "#d0d0d0",
  accent: "#4078f2",
  hover: "#e4e6eb",
  text: "#1f2328",
  error: "#e45649",
  dirty: "#c18401",
  scrollbarTrack: "#f3f3f3",
  scrollbarThumb: "#c4c6cc",
  editorBackground: "#fafafa",
  editorForeground: "#383a42",
  selection: "#d7e5ff",
  gutter: "#f3f3f3",
  terminal: {
    background: "#fafafa",
    foreground: "#383a42",
    cursor: "#4078f2",
    selection: "#d7e5ff",
  },
};

export const builtinThemes: ThemeColors[] = [oneDarkTheme, lightTheme];

export function parseTheme(input: unknown): ThemeColors | null {
  if (typeof input !== "object" || input === null) return null;
  const source = input as Record<string, unknown>;
  if (!isExtensionId(source.id) || typeof source.name !== "string" || !source.name.trim()) {
    return null;
  }
  const colors: Record<string, string> = {};
  for (const field of colorFields) {
    const value = source[field];
    if (typeof value !== "string" || !value.trim()) return null;
    colors[field] = value;
  }
  const terminal = source.terminal;
  if (typeof terminal !== "object" || terminal === null) return null;
  const term = terminal as Record<string, unknown>;
  for (const field of ["background", "foreground", "cursor", "selection"] as const) {
    if (typeof term[field] !== "string" || !term[field].trim()) return null;
  }
  return {
    id: source.id,
    name: source.name.trim(),
    dark: source.dark === true,
    background: colors.background,
    foreground: colors.foreground,
    muted: colors.muted,
    panel: colors.panel,
    border: colors.border,
    accent: colors.accent,
    hover: colors.hover,
    text: colors.text,
    error: colors.error,
    dirty: colors.dirty,
    scrollbarTrack: colors.scrollbarTrack,
    scrollbarThumb: colors.scrollbarThumb,
    editorBackground: colors.editorBackground,
    editorForeground: colors.editorForeground,
    selection: colors.selection,
    gutter: colors.gutter,
    terminal: {
      background: term.background as string,
      foreground: term.foreground as string,
      cursor: term.cursor as string,
      selection: term.selection as string,
    },
  };
}

export function resolveTheme(id: string, registered: ThemeColors[]): ThemeColors {
  return (
    registered.find((theme) => theme.id === id) ??
    builtinThemes.find((theme) => theme.id === id) ??
    oneDarkTheme
  );
}

export function themeVariables(theme: ThemeColors): Record<string, string> {
  return {
    "--bg": theme.background,
    "--fg": theme.foreground,
    "--muted": theme.muted,
    "--panel": theme.panel,
    "--border": theme.border,
    "--accent": theme.accent,
    "--hover": theme.hover,
    "--text": theme.text,
    "--error": theme.error,
    "--dirty": theme.dirty,
    "--scrollbar-track": theme.scrollbarTrack,
    "--scrollbar-thumb": theme.scrollbarThumb,
  };
}

export function applyTheme(theme: ThemeColors) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  for (const [key, value] of Object.entries(themeVariables(theme))) {
    root.style.setProperty(key, value);
  }
  root.style.colorScheme = theme.dark ? "dark" : "light";
}

export function editorChrome(theme: ThemeColors): Extension {
  const chrome = EditorView.theme(
    {
      "&": {
        backgroundColor: theme.editorBackground,
        color: theme.editorForeground,
      },
      ".cm-content": { caretColor: theme.accent },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: theme.accent },
      ".cm-gutters": {
        backgroundColor: theme.gutter,
        color: theme.muted,
        borderRight: `1px solid ${theme.border}`,
        userSelect: "none",
      },
      ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: theme.hover },
      "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground":
        {
          backgroundColor: theme.selection,
        },
      ".cm-panels": {
        backgroundColor: theme.panel,
        color: theme.foreground,
      },
      ".cm-searchMatch": { backgroundColor: theme.selection },
      ".cm-searchMatch-selected": { backgroundColor: theme.accent },
    },
    { dark: theme.dark },
  );
  if (theme.id === "one-dark") return [oneDark, chrome];
  if (theme.id === "light") return chrome;
  return [syntaxHighlighting(extensionHighlight(theme)), chrome];
}

function extensionHighlight(theme: ThemeColors) {
  return HighlightStyle.define([
    { tag: tags.keyword, color: theme.accent },
    { tag: [tags.string, tags.special(tags.string), tags.regexp, tags.inserted], color: theme.dirty },
    {
      tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment, tags.meta],
      color: theme.muted,
      fontStyle: "italic",
    },
    { tag: [tags.function(tags.variableName), tags.labelName, tags.link], color: theme.accent },
    { tag: [tags.className, tags.typeName, tags.number, tags.atom, tags.bool], color: theme.dirty },
    { tag: [tags.operator, tags.operatorKeyword], color: theme.accent },
    {
      tag: [tags.name, tags.propertyName, tags.variableName, tags.definition(tags.name)],
      color: theme.editorForeground,
    },
    { tag: tags.invalid, color: theme.error },
    { tag: tags.strong, fontWeight: "bold" },
    { tag: tags.emphasis, fontStyle: "italic" },
    { tag: tags.strikethrough, textDecoration: "line-through" },
    { tag: tags.heading, fontWeight: "bold", color: theme.accent },
  ]);
}

export function terminalColors(theme: ThemeColors) {
  return {
    background: theme.terminal.background,
    foreground: theme.terminal.foreground,
    cursor: theme.terminal.cursor,
    selectionBackground: theme.terminal.selection,
  };
}
