import { bundledLanguage } from "./editor/builtin";
import { languageContribution, type ExtensionLanguage } from "./editor/extensionLanguage";
import {
  registerExtension,
  unregisterExtension,
  type CommandContext,
  type CommandContribution,
  type EditorExtension,
  type FormatterContribution,
} from "./editor/registry";
import { setExtraSnippets } from "./editor/snippets";
import { isExtensionId } from "./ids";
import { setExtensionBindings } from "./keybindings";
import { parseTheme } from "./theme";

const DISABLED_KEY = "quark.disabledExtensions";

export type ManifestCommand = { id: string; title: string };
export type ManifestSnippet = { language: string; label: string; template: string };
export type ManifestBinding = { key: string; command: string };
export type ManifestLanguage = { id: string; name: string; extensions: string[]; language: string };

export type ExtensionManifest = {
  id: string;
  name: string;
  description?: string;
  theme?: string;
  main?: string;
  contributes?: {
    commands?: ManifestCommand[];
    snippets?: ManifestSnippet[];
    keybindings?: ManifestBinding[];
    languages?: ManifestLanguage[];
  };
};

export type LoadedExtension = {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  error: string;
  commands: ManifestCommand[];
  snippets: { language: string; label: string }[];
  keybindings: ManifestBinding[];
  theme: string;
};

export type InstalledExtension = {
  id: string;
  name: string;
};

export type ExtensionApi = {
  registerTheme: (theme: unknown) => void;
  registerCommand: (command: CommandContribution) => void;
  registerFormatter: (formatter: FormatterContribution) => void;
  registerLanguage: (language: ExtensionLanguage) => void;
  onOpenFile: (handler: (ctx: CommandContext) => void) => void;
};

const loadedIds: string[] = [];
const openFileHandlers: { id: string; run: (ctx: CommandContext) => void }[] = [];

export function parseManifest(input: unknown): ExtensionManifest | null {
  if (typeof input !== "object" || input === null) return null;
  const source = input as Record<string, unknown>;
  if (!isExtensionId(source.id)) return null;
  if (typeof source.name !== "string" || !source.name.trim() || source.name.trim().length > 80) {
    return null;
  }
  const manifest: ExtensionManifest = { id: source.id, name: source.name.trim() };
  if (typeof source.description === "string" && source.description.trim()) {
    manifest.description = source.description.trim().slice(0, 280);
  }
  const contributes = parseContributes(source.contributes);
  if (source.contributes !== undefined && !contributes) return null;
  if (contributes) manifest.contributes = contributes;
  if (source.theme !== undefined) {
    const theme = relativeFile(source.theme);
    if (!theme) return null;
    manifest.theme = theme;
  }
  if (source.main !== undefined) {
    const main = relativeFile(source.main);
    if (!main) return null;
    manifest.main = main;
  }
  return manifest;
}

export function runExtensionScript(source: string, api: ExtensionApi) {
  const runner = new Function("quark", `"use strict";\n${source}`) as (api: ExtensionApi) => void;
  runner(api);
}

export function createExtensionApi(
  extensionId: string,
  register: (extension: EditorExtension) => void,
): ExtensionApi {
  return {
    registerTheme(theme) {
      const parsed = parseTheme(theme);
      if (!parsed) throw new Error("invalid theme");
      register({ id: extensionId, themes: [parsed] });
    },
    registerCommand(command) {
      if (!command || typeof command.id !== "string" || typeof command.title !== "string") {
        throw new Error("invalid command");
      }
      register({ id: extensionId, commands: [command] });
    },
    registerFormatter(formatter) {
      if (!formatter || typeof formatter.languageId !== "string" || typeof formatter.format !== "function") {
        throw new Error("invalid formatter");
      }
      register({ id: extensionId, formatters: [formatter] });
    },
    registerLanguage(language) {
      register({ id: extensionId, languages: [languageContribution(language)] });
    },
    onOpenFile(handler) {
      if (typeof handler !== "function") throw new Error("invalid open handler");
      openFileHandlers.push({ id: extensionId, run: handler });
    },
  };
}

export function applyOpenFileHooks(ctx: CommandContext) {
  for (const handler of [...openFileHandlers]) {
    try {
      handler.run(ctx);
    } catch {
      continue;
    }
  }
}

function clearOpenFileHandlers(id?: string) {
  if (!id) {
    openFileHandlers.length = 0;
    return;
  }
  for (let index = openFileHandlers.length - 1; index >= 0; index -= 1) {
    if (openFileHandlers[index]?.id === id) openFileHandlers.splice(index, 1);
  }
}

export function loadDisabledExtensions(): string[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(DISABLED_KEY);
    const parsed = JSON.parse(raw ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id) => typeof id === "string" && isExtensionId(id));
  } catch {
    return [];
  }
}

export function setExtensionEnabled(id: string, enabled: boolean) {
  const disabled = new Set(loadDisabledExtensions());
  if (enabled) disabled.delete(id);
  else disabled.add(id);
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(DISABLED_KEY, JSON.stringify([...disabled]));
  }
}

export async function activateInstalledExtensions(io: {
  list: () => Promise<InstalledExtension[]>;
  read: (id: string, relative: string) => Promise<string>;
  disabled?: string[];
}): Promise<LoadedExtension[]> {
  unloadInstalledExtensions();
  const disabled = new Set(io.disabled ?? loadDisabledExtensions());
  const snippets: ManifestSnippet[] = [];
  const bindings: ManifestBinding[] = [];
  const loaded: LoadedExtension[] = [];
  let installed: InstalledExtension[] = [];
  try {
    installed = await io.list();
  } catch (error) {
    setExtraSnippets([]);
    setExtensionBindings([]);
    return [
      {
        id: "extensions",
        name: "Extensions",
        description: "",
        enabled: false,
        error: message(error),
        commands: [],
        snippets: [],
        keybindings: [],
        theme: "",
      },
    ];
  }
  for (const item of installed) {
    const record = emptyRecord(item);
    try {
      const manifest = parseManifest(JSON.parse(await io.read(item.id, "extension.json")));
      if (!manifest || manifest.id !== item.id) {
        record.error = "invalid manifest";
        loaded.push(record);
        continue;
      }
      record.name = manifest.name;
      record.description = manifest.description ?? "";
      record.commands = manifest.contributes?.commands ?? [];
      record.snippets = (manifest.contributes?.snippets ?? []).map((snippet) => ({
        language: snippet.language,
        label: snippet.label,
      }));
      record.keybindings = manifest.contributes?.keybindings ?? [];
      record.theme = manifest.theme ?? "";
      record.enabled = !disabled.has(manifest.id);
      if (!record.enabled) {
        loaded.push(record);
        continue;
      }
      const extension = extensionFromManifest(manifest);
      if (manifest.theme) {
        const theme = parseTheme(JSON.parse(await io.read(manifest.id, manifest.theme)));
        if (!theme) record.error = "invalid theme";
        else extension.themes = [theme];
      }
      registerExtension(extension);
      loadedIds.push(manifest.id);
      snippets.push(...(manifest.contributes?.snippets ?? []));
      bindings.push(...(manifest.contributes?.keybindings ?? []));
      if (manifest.main) {
        const source = await io.read(manifest.id, manifest.main);
        runExtensionScript(source, createExtensionApi(manifest.id, registerExtension));
      }
    } catch (error) {
      clearOpenFileHandlers(item.id);
      unregisterExtension(item.id);
      const index = loadedIds.indexOf(item.id);
      if (index !== -1) loadedIds.splice(index, 1);
      record.error = message(error);
    }
    loaded.push(record);
  }
  setExtraSnippets(snippets);
  setExtensionBindings(bindings);
  return loaded;
}

export function unloadInstalledExtensions() {
  for (const id of loadedIds) unregisterExtension(id);
  loadedIds.length = 0;
  clearOpenFileHandlers();
}

function emptyRecord(item: InstalledExtension): LoadedExtension {
  return {
    id: item.id,
    name: item.name,
    description: "",
    enabled: true,
    error: "",
    commands: [],
    snippets: [],
    keybindings: [],
    theme: "",
  };
}

function extensionFromManifest(manifest: ExtensionManifest): EditorExtension {
  const extension: EditorExtension = { id: manifest.id };
  const languages = manifest.contributes?.languages ?? [];
  const mapped = languages.flatMap((language) => {
    const bundled = bundledLanguage(language.language);
    if (!bundled || !language.id || !language.name) return [];
    return [
      {
        id: language.id,
        name: language.name,
        extensions: language.extensions.filter((item) => typeof item === "string"),
        load: bundled.load,
      },
    ];
  });
  if (mapped.length > 0) extension.languages = mapped;
  return extension;
}

function parseContributes(value: unknown): ExtensionManifest["contributes"] | null {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  const contributes: NonNullable<ExtensionManifest["contributes"]> = {};
  if (source.commands !== undefined) {
    if (!Array.isArray(source.commands)) return null;
    contributes.commands = source.commands.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const command = item as Record<string, unknown>;
      if (typeof command.id !== "string" || typeof command.title !== "string") return [];
      if (!isExtensionId(command.id) && !/^[\w.-]+$/.test(command.id)) return [];
      return [{ id: command.id, title: command.title.slice(0, 80) }];
    });
  }
  if (source.snippets !== undefined) {
    if (!Array.isArray(source.snippets)) return null;
    const snippets: ManifestSnippet[] = [];
    for (const item of source.snippets) {
      if (!item || typeof item !== "object") return null;
      const snippet = item as Record<string, unknown>;
      if (
        typeof snippet.language !== "string" ||
        typeof snippet.label !== "string" ||
        typeof snippet.template !== "string" ||
        snippet.template.length > 2000
      ) {
        return null;
      }
      snippets.push({
        language: snippet.language,
        label: snippet.label.slice(0, 40),
        template: snippet.template,
      });
    }
    contributes.snippets = snippets;
  }
  if (source.keybindings !== undefined) {
    if (!Array.isArray(source.keybindings)) return null;
    const keybindings: ManifestBinding[] = [];
    for (const item of source.keybindings) {
      if (!item || typeof item !== "object") return null;
      const binding = item as Record<string, unknown>;
      if (typeof binding.key !== "string" || typeof binding.command !== "string") return null;
      keybindings.push({ key: binding.key, command: binding.command });
    }
    contributes.keybindings = keybindings;
  }
  if (source.languages !== undefined) {
    if (!Array.isArray(source.languages)) return null;
    const languages: ManifestLanguage[] = [];
    for (const item of source.languages) {
      if (!item || typeof item !== "object") return null;
      const language = item as Record<string, unknown>;
      if (
        typeof language.id !== "string" ||
        typeof language.name !== "string" ||
        typeof language.language !== "string" ||
        !Array.isArray(language.extensions)
      ) {
        return null;
      }
      languages.push({
        id: language.id,
        name: language.name,
        language: language.language,
        extensions: language.extensions.filter((entry) => typeof entry === "string"),
      });
    }
    contributes.languages = languages;
  }
  return contributes;
}

function relativeFile(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > 120) return null;
  if (value.startsWith("/") || value.startsWith("\\") || value.includes("..") || value.includes("\\")) {
    return null;
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(value)) return null;
  return value;
}

function message(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
