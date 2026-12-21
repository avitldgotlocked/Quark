import { isExtensionId } from "./ids";
import { defaultBindings, normalizeChord } from "./keybindings";

export type ShellChoice = "powershell" | "cmd" | "bash" | "sh" | "zsh";
export type SidebarSide = "left" | "right";

export const DEFAULT_FONT_FAMILY = "\"JetBrains Mono\", \"Cascadia Code\", Consolas, ui-monospace, monospace";
const FONT_FAMILY = /^[A-Za-z0-9 ,'"-]{1,80}$/;

export type Settings = {
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  showExplorer: boolean;
  sidebarSide: SidebarSide;
  showTerminal: boolean;
  sidebarWidth: number;
  terminalHeight: number;
  shell: ShellChoice;
  theme: string;
  minimap: boolean;
  keybindings: Record<string, string>;
  formatOnSave: boolean;
  formatOnType: boolean;
  fontFamily: string;
  autoSave: boolean;
  showWhitespace: boolean;
  showRuler: boolean;
  rulerColumn: number;
};

export const defaultSettings: Settings = {
  fontSize: 14,
  tabSize: 2,
  wordWrap: false,
  showExplorer: true,
  sidebarSide: "left",
  showTerminal: false,
  sidebarWidth: 288,
  terminalHeight: 200,
  shell: defaultShell(),
  theme: "one-dark",
  minimap: false,
  keybindings: {},
  formatOnSave: false,
  formatOnType: false,
  fontFamily: DEFAULT_FONT_FAMILY,
  autoSave: false,
  showWhitespace: false,
  showRuler: false,
  rulerColumn: 80,
};

const STORAGE_KEY = "quark.settings";

export function normalizeFontFamily(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_FONT_FAMILY;
  const trimmed = value.trim();
  if (!FONT_FAMILY.test(trimmed)) return DEFAULT_FONT_FAMILY;
  return trimmed;
}

export function hostPlatform(): "windows" | "unix" {
  if (typeof navigator !== "undefined") {
    if (/Windows/i.test(navigator.userAgent)) return "windows";
    if (/Linux|Mac OS X|Macintosh|X11/i.test(navigator.userAgent)) return "unix";
  }
  const platform = (globalThis as { process?: { platform?: string } }).process?.platform;
  if (platform === "win32") return "windows";
  if (platform) return "unix";
  return "windows";
}

export function shellChoices(): ShellChoice[] {
  return hostPlatform() === "windows" ? ["powershell", "cmd"] : ["bash", "sh", "zsh"];
}

export function defaultShell(): ShellChoice {
  return hostPlatform() === "windows" ? "powershell" : "bash";
}

export function shellLabel(shell: ShellChoice): string {
  switch (shell) {
    case "powershell":
      return "PowerShell";
    case "cmd":
      return "Command Prompt";
    case "bash":
      return "bash";
    case "sh":
      return "sh";
    case "zsh":
      return "zsh";
  }
}

function normalizeShell(value: unknown): ShellChoice {
  if (typeof value === "string" && shellChoices().includes(value as ShellChoice)) {
    return value as ShellChoice;
  }
  return defaultShell();
}

export function normalizeSettings(input: unknown): Settings {
  const source = isRecord(input) ? input : {};
  return {
    fontSize: numberOrDefault(source.fontSize, defaultSettings.fontSize, 10, 32),
    tabSize: numberOrDefault(source.tabSize, defaultSettings.tabSize, 1, 8),
    wordWrap: booleanOrDefault(source.wordWrap, defaultSettings.wordWrap),
    showExplorer: booleanOrDefault(source.showExplorer, defaultSettings.showExplorer),
    sidebarSide: source.sidebarSide === "right" ? "right" : "left",
    showTerminal: booleanOrDefault(source.showTerminal, defaultSettings.showTerminal),
    sidebarWidth: sidebarWidthOrDefault(source.sidebarWidth),
    terminalHeight: numberOrDefault(
      source.terminalHeight,
      defaultSettings.terminalHeight,
      120,
      600,
    ),
    shell: normalizeShell(source.shell),
    theme: isExtensionId(source.theme) ? source.theme : defaultSettings.theme,
    minimap: booleanOrDefault(source.minimap, defaultSettings.minimap),
    keybindings: normalizeKeybindings(source.keybindings),
    formatOnSave: booleanOrDefault(source.formatOnSave, defaultSettings.formatOnSave),
    formatOnType: booleanOrDefault(source.formatOnType, defaultSettings.formatOnType),
    fontFamily: normalizeFontFamily(source.fontFamily),
    autoSave: booleanOrDefault(source.autoSave, defaultSettings.autoSave),
    showWhitespace: booleanOrDefault(source.showWhitespace, defaultSettings.showWhitespace),
    showRuler: booleanOrDefault(source.showRuler, defaultSettings.showRuler),
    rulerColumn: rulerColumnOrDefault(source.rulerColumn),
  };
}

export function clampSidebarWidth(width: number): number {
  return Math.min(640, Math.max(220, Math.round(width)));
}

export function clampTerminalHeight(height: number): number {
  return Math.min(600, Math.max(120, Math.round(height)));
}

export function loadSettings(): Settings {
  if (typeof localStorage === "undefined") return { ...defaultSettings };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...defaultSettings };
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(settings: Settings): Settings {
  const normalized = normalizeSettings(settings);
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  }
  return normalized;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function rulerColumnOrDefault(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return defaultSettings.rulerColumn;
  return Math.min(200, Math.max(40, Math.round(value)));
}

function sidebarWidthOrDefault(value: unknown): number {
  if (value === 520 || value === 408) return defaultSettings.sidebarWidth;
  return numberOrDefault(value, defaultSettings.sidebarWidth, 220, 640);
}

function numberOrDefault(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    return fallback;
  }
  return value;
}

function normalizeKeybindings(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const bindings: Record<string, string> = {};
  for (const [command, chord] of Object.entries(value)) {
    if (!defaultBindings[command]) continue;
    const normalized = normalizeChord(chord);
    if (normalized) bindings[command] = normalized;
  }
  return bindings;
}

function booleanOrDefault(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}
