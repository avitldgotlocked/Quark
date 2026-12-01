export const DIRTY_LIMIT = 1_000_000;
export const RECENT_FILE_LIMIT = 15;
export const RECENT_FOLDER_LIMIT = 10;

const STORAGE_KEY = "quark.session";

export type SessionTab = {
  path: string;
  cursor: number;
  scrollTop: number;
  dirtyContent: string | null;
};

export type Session = {
  workspace: string | null;
  tabs: SessionTab[];
  activePath: string | null;
  recentFiles: string[];
  recentFolders: string[];
};

export const emptySession: Session = {
  workspace: null,
  tabs: [],
  activePath: null,
  recentFiles: [],
  recentFolders: [],
};

export function normalizeSession(input: unknown): Session {
  const source = isRecord(input) ? input : {};
  const tabs = Array.isArray(source.tabs)
    ? source.tabs.flatMap((item) => {
        const tab = normalizeTab(item);
        return tab ? [tab] : [];
      })
    : [];
  const activePath = typeof source.activePath === "string" ? source.activePath : null;
  return {
    workspace: typeof source.workspace === "string" && source.workspace ? source.workspace : null,
    tabs,
    activePath: activePath && tabs.some((tab) => tab.path === activePath) ? activePath : (tabs[0]?.path ?? null),
    recentFiles: uniqueStrings(source.recentFiles, RECENT_FILE_LIMIT),
    recentFolders: uniqueStrings(source.recentFolders, RECENT_FOLDER_LIMIT),
  };
}

export function remember(list: string[], path: string, limit: number): string[] {
  return [path, ...list.filter((item) => item !== path)].slice(0, limit);
}

export function loadSession(): Session {
  if (typeof localStorage === "undefined") return { ...emptySession, tabs: [] };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...emptySession, tabs: [] };
    return normalizeSession(JSON.parse(raw));
  } catch {
    return { ...emptySession, tabs: [] };
  }
}

export function saveSession(session: Session) {
  const normalized = normalizeSession(session);
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  }
  return normalized;
}

function normalizeTab(input: unknown): SessionTab | null {
  if (!isRecord(input) || typeof input.path !== "string" || !input.path) return null;
  const dirty = typeof input.dirtyContent === "string" ? input.dirtyContent : null;
  return {
    path: input.path,
    cursor: nonNegative(input.cursor),
    scrollTop: nonNegative(input.scrollTop),
    dirtyContent: dirty !== null && dirty.length <= DIRTY_LIMIT ? dirty : null,
  };
}

function uniqueStrings(input: unknown, limit: number): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of input) {
    if (typeof item !== "string" || !item || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
    if (result.length >= limit) break;
  }
  return result;
}

function nonNegative(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
  return Math.round(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
