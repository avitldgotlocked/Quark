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
  name: "Quark Dark",
  dark: true,
  background: "#1b1c23",
  foreground: "#b8bbca",
  muted: "#737790",
  panel: "#141519",
  border: "#262833",
  accent: "#9a8cff",
  hover: "#23252f",
  text: "#eceef6",
  error: "#f2777a",
  dirty: "#e9b96e",
  scrollbarTrack: "transparent",
  scrollbarThumb: "#363948",
  editorBackground: "#1b1c23",
  editorForeground: "#c3c6d4",
  selection: "#33345a",
  gutter: "#1b1c23",
  terminal: {
    background: "#1b1c23",
    foreground: "#c3c6d4",
    cursor: "#9a8cff",
    selection: "#33345a",
  },
};

export const lightTheme: ThemeColors = {
  id: "light",
  name: "Quark Light",
  dark: false,
  background: "#ffffff",
  foreground: "#3b3d4a",
  muted: "#6e7182",
  panel: "#f1f1f5",
  border: "#e1e1e9",
  accent: "#5a4fe0",
  hover: "#e6e6ee",
  text: "#14151b",
  error: "#d23f4a",
  dirty: "#b0700f",
  scrollbarTrack: "transparent",
  scrollbarThumb: "#cacbd6",
  editorBackground: "#ffffff",
  editorForeground: "#2b2d38",
  selection: "#dcd9ff",
  gutter: "#ffffff",
  terminal: {
    background: "#ffffff",
    foreground: "#2b2d38",
    cursor: "#5a4fe0",
    selection: "#dcd9ff",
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
    "--editor-bg": theme.editorBackground,
    "--selection": theme.selection,
    "--git-modified": theme.dirty,
    "--git-added": theme.dark ? "#8ccf8a" : "#2f8a3e",
    "--git-untracked": theme.accent,
    "--on-accent": theme.dark ? "#14121f" : "#ffffff",
    "--shadow-pop": theme.dark
      ? "0 1px 0 rgb(255 255 255 / 4%) inset, 0 12px 32px -6px rgb(0 0 0 / 55%), 0 2px 6px rgb(0 0 0 / 30%)"
      : "0 12px 32px -8px rgb(20 20 40 / 18%), 0 2px 6px rgb(20 20 40 / 8%)",
    "--scrim": theme.dark ? "rgb(6 6 10 / 55%)" : "rgb(30 30 50 / 22%)",
  };
}

export function applyTheme(theme: ThemeColors) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  for (const [key, value] of Object.entries(themeVariables(theme))) {
    root.style.setProperty(key, value);
  }
  root.style.colorScheme = theme.dark ? "dark" : "light";
  root.dataset.theme = theme.dark ? "dark" : "light";
}

export function terminalColors(theme: ThemeColors) {
  return {
    background: theme.terminal.background,
    foreground: theme.terminal.foreground,
    cursor: theme.terminal.cursor,
    selectionBackground: theme.terminal.selection,
  };
}
