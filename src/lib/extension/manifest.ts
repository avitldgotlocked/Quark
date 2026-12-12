import { isExtensionId } from "../ids";
import { QUARK_API_VERSION, satisfiesRange, validRange } from "./semver";

export const EXTENSION_PERMISSIONS = ["workspace.read", "workspace.write", "network", "process"] as const;
export type ExtensionPermission = (typeof EXTENSION_PERMISSIONS)[number];

const MANIFEST_FIELDS = new Set([
  "id",
  "name",
  "version",
  "publisher",
  "description",
  "engines",
  "main",
  "activationEvents",
  "categories",
  "permissions",
  "extensionDependencies",
  "contributes",
  "theme",
]);

const CONTRIBUTION_FIELDS = new Set(["commands", "snippets", "keybindings", "languages"]);

export type ManifestCommand = { id: string; title: string };
export type ManifestSnippet = { language: string; label: string; template: string };
export type ManifestBinding = { key: string; command: string };
export type ManifestLanguage = { id: string; name: string; extensions: string[]; language: string };

export type ExtensionManifest = {
  id: string;
  name: string;
  version: string;
  publisher: string;
  description: string;
  engines: { quark: string };
  main?: string;
  activationEvents: string[];
  categories: string[];
  permissions: ExtensionPermission[];
  extensionDependencies: Record<string, string>;
  contributes?: {
    commands?: ManifestCommand[];
    snippets?: ManifestSnippet[];
    keybindings?: ManifestBinding[];
    languages?: ManifestLanguage[];
  };
  theme?: string;
};

export type ManifestSource = {
  id: string;
  manifest: ExtensionManifest | null;
  error: string;
  enabled: boolean;
};

export type PlannedExtension = ManifestSource & {
  startup: boolean;
  sequence: number;
};

export function readManifest(input: unknown): ExtensionManifest {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new Error("manifest must be an object");
  const source = input as Record<string, unknown>;
  for (const key of Object.keys(source)) {
    if (!MANIFEST_FIELDS.has(key)) throw new Error(`unknown field: ${key}`);
  }
  if (!isExtensionId(source.id)) throw new Error("extension id is missing or not allowed");
  if (typeof source.name !== "string" || !source.name.trim() || source.name.trim().length > 80) {
    throw new Error("extension name is missing");
  }
  const version = source.version === undefined ? "0.0.0" : requireVersion(source.version);
  const publisher = source.publisher === undefined ? publisherFromId(source.id) : requireText(source.publisher, "publisher", 60);
  const manifest: ExtensionManifest = {
    id: source.id,
    name: source.name.trim(),
    version,
    publisher,
    description: "",
    engines: { quark: "*" },
    activationEvents: ["*"],
    categories: [],
    permissions: [],
    extensionDependencies: {},
  };
  if (source.description !== undefined) manifest.description = requireText(source.description, "description", 280);
  if (source.engines !== undefined) manifest.engines = readEngines(source.engines);
  if (source.main !== undefined) manifest.main = relativeFile(source.main, "main");
  if (source.theme !== undefined) manifest.theme = relativeFile(source.theme, "theme");
  if (source.activationEvents !== undefined) manifest.activationEvents = readEvents(source.activationEvents);
  if (source.categories !== undefined) manifest.categories = readCategories(source.categories);
  if (source.permissions !== undefined) manifest.permissions = readPermissions(source.permissions);
  if (source.extensionDependencies !== undefined) manifest.extensionDependencies = readDependencies(source.extensionDependencies);
  if (source.contributes !== undefined) {
    const contributes = readContributes(source.contributes);
    if (contributes) manifest.contributes = contributes;
  }
  return manifest;
}

export function planExtensions(entries: ManifestSource[], apiVersion = QUARK_API_VERSION): PlannedExtension[] {
  const seen = new Set<string>();
  const planned: PlannedExtension[] = entries.map((entry) => ({ ...entry, startup: false, sequence: -1 }));
  for (const entry of planned) {
    if (seen.has(entry.id)) {
      entry.error = entry.error || "duplicate extension id";
      entry.manifest = null;
      continue;
    }
    seen.add(entry.id);
  }
  const ready = new Map<string, PlannedExtension>();
  for (const entry of planned) {
    if (!entry.enabled || entry.error || !entry.manifest) continue;
    if (!satisfiesRange(apiVersion, entry.manifest.engines.quark)) {
      entry.error = `requires Quark API ${entry.manifest.engines.quark}, this editor provides ${apiVersion}`;
      continue;
    }
    ready.set(entry.id, entry);
  }
  let pending = true;
  while (pending) {
    pending = false;
    for (const entry of [...ready.values()]) {
      const problem = dependencyProblem(entry, planned, ready);
      if (!problem) continue;
      entry.error = problem;
      ready.delete(entry.id);
      pending = true;
    }
  }
  const cycles = dependencyCycles([...ready.values()]);
  for (const id of cycles) {
    const entry = ready.get(id);
    if (entry) entry.error = "dependency cycle";
    ready.delete(id);
  }
  const ordered = topological([...ready.values()]);
  ordered.forEach((entry, index) => {
    entry.sequence = index;
    entry.startup = entry.manifest?.activationEvents.includes("*") ?? false;
  });
  return planned;
}

function dependencyProblem(
  entry: PlannedExtension,
  planned: PlannedExtension[],
  ready: Map<string, PlannedExtension>,
): string {
  for (const [dependency, range] of Object.entries(entry.manifest?.extensionDependencies ?? {})) {
    if (dependency === entry.id) return "dependency cycle";
    const installed = planned.find((item) => item.id === dependency);
    if (!installed) return `missing dependency ${dependency}`;
    if (!installed.enabled) return `dependency ${dependency} is disabled`;
    if (!installed.manifest || installed.error || !ready.has(dependency)) {
      return `dependency ${dependency} failed to load`;
    }
    if (!satisfiesRange(installed.manifest.version, range)) {
      return `dependency ${dependency}@${installed.manifest.version} does not satisfy ${range}`;
    }
  }
  return "";
}

function dependencyCycles(entries: PlannedExtension[]): Set<string> {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const cyclic = new Set<string>();
  const walk = (id: string, stack: string[]) => {
    if (visited.has(id) || !byId.has(id)) return;
    if (visiting.has(id)) {
      const start = stack.indexOf(id);
      for (const item of stack.slice(start)) cyclic.add(item);
      cyclic.add(id);
      return;
    }
    visiting.add(id);
    stack.push(id);
    for (const dependency of Object.keys(byId.get(id)?.manifest?.extensionDependencies ?? {})) {
      if (byId.has(dependency)) walk(dependency, stack);
    }
    stack.pop();
    visiting.delete(id);
    visited.add(id);
  };
  for (const entry of entries) walk(entry.id, []);
  return cyclic;
}

function topological(entries: PlannedExtension[]): PlannedExtension[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const ordered: PlannedExtension[] = [];
  const placed = new Set<string>();
  const visit = (entry: PlannedExtension) => {
    if (placed.has(entry.id)) return;
    placed.add(entry.id);
    for (const dependency of Object.keys(entry.manifest?.extensionDependencies ?? {})) {
      const target = byId.get(dependency);
      if (target) visit(target);
    }
    ordered.push(entry);
  };
  for (const entry of entries) visit(entry);
  return ordered;
}

function publisherFromId(id: string): string {
  const dot = id.indexOf(".");
  return dot > 0 ? id.slice(0, dot) : id;
}

function requireVersion(value: unknown): string {
  if (typeof value !== "string" || !/^(\d+)\.(\d+)\.(\d+)$/.test(value.trim())) {
    throw new Error("version must be major.minor.patch");
  }
  return value.trim();
}

function requireText(value: unknown, label: string, limit: number): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${label} is missing`);
  return value.trim().slice(0, limit);
}

function readEngines(value: unknown): { quark: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("engines must be an object");
  const source = value as Record<string, unknown>;
  for (const key of Object.keys(source)) {
    if (key !== "quark") throw new Error(`unknown field: engines.${key}`);
  }
  if (source.quark === undefined) return { quark: "*" };
  if (typeof source.quark !== "string" || !validRange(source.quark)) throw new Error("invalid engines.quark");
  return { quark: source.quark.trim() };
}

function readEvents(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error("activationEvents must list when the extension loads");
  return value.map((item) => {
    if (typeof item !== "string") throw new Error("invalid activation event");
    if (item === "*") return item;
    const language = /^onLanguage:([A-Za-z0-9_+#.-]{1,64})$/.exec(item);
    const command = /^onCommand:([\w.-]{1,80})$/.exec(item);
    if (!language && !command) throw new Error(`invalid activation event: ${item}`);
    return item;
  });
}

function readCategories(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error("categories must be a list");
  if (value.length > 12) throw new Error("too many categories");
  return value.map((item) => requireText(item, "category", 40));
}

function readPermissions(value: unknown): ExtensionPermission[] {
  if (!Array.isArray(value)) throw new Error("permissions must be a list");
  const permissions: ExtensionPermission[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !EXTENSION_PERMISSIONS.includes(item as ExtensionPermission)) {
      throw new Error(`unknown permission: ${String(item)}`);
    }
    if (!permissions.includes(item as ExtensionPermission)) permissions.push(item as ExtensionPermission);
  }
  return permissions;
}

function readDependencies(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("extensionDependencies must be an object");
  const dependencies: Record<string, string> = {};
  for (const [id, range] of Object.entries(value as Record<string, unknown>)) {
    if (!isExtensionId(id)) throw new Error(`invalid dependency: ${id}`);
    if (typeof range !== "string" || !validRange(range)) throw new Error(`invalid dependency range: ${id}`);
    dependencies[id] = range.trim();
  }
  return dependencies;
}

function readContributes(value: unknown): ExtensionManifest["contributes"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("contributes must be an object");
  const source = value as Record<string, unknown>;
  for (const key of Object.keys(source)) {
    if (!CONTRIBUTION_FIELDS.has(key)) throw new Error(`unknown contribution: ${key}`);
  }
  const contributes: NonNullable<ExtensionManifest["contributes"]> = {};
  if (source.commands !== undefined) contributes.commands = readCommands(source.commands);
  if (source.snippets !== undefined) contributes.snippets = readSnippets(source.snippets);
  if (source.keybindings !== undefined) contributes.keybindings = readBindings(source.keybindings);
  if (source.languages !== undefined) contributes.languages = readLanguages(source.languages);
  return contributes;
}

function readCommands(value: unknown): ManifestCommand[] {
  if (!Array.isArray(value)) throw new Error("commands must be a list");
  return value.map((item) => {
    if (!item || typeof item !== "object") throw new Error("invalid command");
    const command = item as Record<string, unknown>;
    if (typeof command.id !== "string" || !/^[\w.-]+$/.test(command.id) || typeof command.title !== "string" || !command.title.trim()) {
      throw new Error("invalid command");
    }
    return { id: command.id, title: command.title.trim().slice(0, 80) };
  });
}

function readSnippets(value: unknown): ManifestSnippet[] {
  if (!Array.isArray(value)) throw new Error("snippets must be a list");
  return value.map((item) => {
    if (!item || typeof item !== "object") throw new Error("invalid snippet");
    const snippet = item as Record<string, unknown>;
    if (
      typeof snippet.language !== "string" ||
      typeof snippet.label !== "string" ||
      typeof snippet.template !== "string" ||
      !snippet.label.trim() ||
      snippet.template.length > 2000
    ) {
      throw new Error("invalid snippet");
    }
    return { language: snippet.language, label: snippet.label.trim().slice(0, 40), template: snippet.template };
  });
}

function readBindings(value: unknown): ManifestBinding[] {
  if (!Array.isArray(value)) throw new Error("keybindings must be a list");
  return value.map((item) => {
    if (!item || typeof item !== "object") throw new Error("invalid keybinding");
    const binding = item as Record<string, unknown>;
    if (typeof binding.key !== "string" || typeof binding.command !== "string" || !binding.key.trim()) {
      throw new Error("invalid keybinding");
    }
    return { key: binding.key.trim(), command: binding.command };
  });
}

function readLanguages(value: unknown): ManifestLanguage[] {
  if (!Array.isArray(value)) throw new Error("languages must be a list");
  return value.map((item) => {
    if (!item || typeof item !== "object") throw new Error("invalid language");
    const language = item as Record<string, unknown>;
    if (
      typeof language.id !== "string" ||
      typeof language.name !== "string" ||
      typeof language.language !== "string" ||
      !Array.isArray(language.extensions)
    ) {
      throw new Error("invalid language");
    }
    return {
      id: language.id,
      name: language.name,
      language: language.language,
      extensions: language.extensions.filter((entry) => typeof entry === "string"),
    };
  });
}

function relativeFile(value: unknown, label: string): string {
  if (typeof value !== "string" || !value || value.length > 120) throw new Error(`${label} path is invalid`);
  if (value.startsWith("/") || value.startsWith("\\") || value.includes("..") || value.includes("\\")) {
    throw new Error(`${label} path is outside the extension`);
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(value)) throw new Error(`${label} path is invalid`);
  return value;
}
