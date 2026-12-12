import {
  clearProviders,
  dropProvider,
  registerCodeActionProvider,
  registerCompletionProvider as registerEngineCompletion,
  registerDiagnosticProvider as registerEngineDiagnostic,
  registerFoldProvider,
  registerHoverProvider,
  registerInlayProvider,
  registerRenameProvider,
  registerSemanticTokenProvider,
  registerSignatureProvider,
  registerSymbolProvider,
  type CompletionProvider,
  type DiagnosticProvider,
  type ProviderKind,
} from "./engine/providers";
import { bundledLanguage } from "./editor/builtin";
import { languageContribution, type ExtensionLanguage } from "./editor/extensionLanguage";
import {
  registerExtension,
  removeCommand,
  removeFormatter,
  removeLanguage,
  removeTheme,
  unregisterExtension,
  type CommandContext,
  type CommandContribution,
  type FormatterContribution,
} from "./editor/registry";
import { setExtraSnippets } from "./editor/snippets";
import {
  planExtensions,
  readManifest,
  type ExtensionManifest,
  type ExtensionPermission,
  type ManifestBinding,
  type ManifestCommand,
  type ManifestSnippet,
} from "./extension/manifest";
import { setExtensionBindings } from "./keybindings";
import { isExtensionId } from "./ids";
import { parseTheme } from "./theme";

const DISABLED_KEY = "quark.disabledExtensions";
const DENIAL_KEY = "quark.extensionDenials";
const LOG_LIMIT = 80;

export type { ExtensionManifest, ManifestBinding, ManifestCommand, ManifestSnippet };

export type Disposable = { dispose(): void };

export type ExtensionContext = {
  subscriptions: Disposable[];
  extensionPath: string;
  storagePath: string;
  globalStoragePath: string;
  logger: {
    info: (message: string) => void;
    warn: (message: string) => void;
    error: (message: string) => void;
  };
};

export type LoadedExtension = {
  id: string;
  name: string;
  description: string;
  version: string;
  publisher: string;
  categories: string[];
  permissions: string[];
  denied: string[];
  enabled: boolean;
  error: string;
  commands: ManifestCommand[];
  snippets: { language: string; label: string }[];
  keybindings: ManifestBinding[];
  theme: string;
  logs: string[];
};

export type InstalledExtension = {
  id: string;
  name: string;
  path?: string;
  storagePath?: string;
  globalStoragePath?: string;
};

export type ExtensionApi = {
  registerTheme: (theme: unknown) => Disposable;
  registerCommand: (command: CommandContribution) => Disposable;
  registerFormatter: (formatter: FormatterContribution) => Disposable;
  registerLanguage: (language: ExtensionLanguage) => Disposable;
  registerCompletionProvider: (provider: Pick<CompletionProvider, "languageId" | "provide">) => Disposable;
  registerDiagnosticProvider: (provider: Pick<DiagnosticProvider, "languageId" | "provide">) => Disposable;
  registerHoverProvider: (provider: { languageId: string; provide: (context: { text: string; offset: number; languageId: string }) => string | null | Promise<string | null> }) => Disposable;
  registerSignatureProvider: (provider: { languageId: string; provide: (context: { text: string; offset: number; languageId: string }) => string | null | Promise<string | null> }) => Disposable;
  registerSymbolProvider: (provider: { languageId: string; provide: (text: string) => { name: string; line: number; endLine?: number; kind?: string }[] | Promise<{ name: string; line: number; endLine?: number; kind?: string }[]> }) => Disposable;
  registerCodeActionProvider: (provider: { languageId: string; provide: (context: { text: string; from: number; to: number; languageId: string }) => { title: string; edits: { from: number; to: number; insert: string }[] }[] | Promise<{ title: string; edits: { from: number; to: number; insert: string }[] }[]> }) => Disposable;
  registerInlayProvider: (provider: { languageId: string; provide: (context: { text: string; from: number; to: number; languageId: string }) => { offset: number; text: string }[] | Promise<{ offset: number; text: string }[]> }) => Disposable;
  registerSemanticTokenProvider: (provider: { languageId: string; provide: (context: { text: string; from: number; to: number; languageId: string }) => { from: number; to: number; type: string }[] | Promise<{ from: number; to: number; type: string }[]> }) => Disposable;
  registerRenameProvider: (provider: { languageId: string; provide: (context: { text: string; offset: number; languageId: string }) => { from: number; to: number }[] | Promise<{ from: number; to: number }[]> }) => Disposable;
  registerFoldProvider: (provider: { languageId: string; provide: (text: string) => { start: number; end: number }[] | Promise<{ start: number; end: number }[]> }) => Disposable;
  onOpenFile: (handler: (ctx: CommandContext) => void) => Disposable;
  workspace: {
    readFile: (path: string) => Promise<string>;
    writeFile: (path: string, contents: string) => Promise<void>;
  };
};

export type ExtensionIo = {
  list: () => Promise<InstalledExtension[]>;
  read: (id: string, relative: string) => Promise<string>;
  disabled?: string[];
  denials?: Record<string, string[]>;
  readWorkspace?: (id: string, path: string) => Promise<string>;
  writeWorkspace?: (id: string, path: string, contents: string) => Promise<void>;
};

type Runtime = {
  manifest: ExtensionManifest;
  record: LoadedExtension;
  subscriptions: Disposable[];
  activated: boolean;
  deactivate: (() => void | Promise<void>) | null;
  paths: { extensionPath: string; storagePath: string; globalStoragePath: string };
  denials: string[];
};

const openFileHandlers: { id: string; run: (ctx: CommandContext) => void }[] = [];
const runtimes = new Map<string, Runtime>();
const records = new Map<string, LoadedExtension>();
const logs = new Map<string, string[]>();
const commandOwners = new Map<string, string>();
const snippetSets = new Map<string, ManifestSnippet[]>();
const bindingSets = new Map<string, ManifestBinding[]>();
let activeIo: ExtensionIo | null = null;

export function parseManifest(input: unknown): ExtensionManifest | null {
  try {
    return readManifest(input);
  } catch {
    return null;
  }
}

export function runExtensionScript(source: string, api: ExtensionApi): { activate: ((context: ExtensionContext) => void | Promise<void>) | null; deactivate: (() => void | Promise<void>) | null } {
  const runner = new Function(
    "quark",
    `"use strict";\n${source}\n;return { activate: typeof activate === "function" ? activate : null, deactivate: typeof deactivate === "function" ? deactivate : null };`,
  ) as (api: ExtensionApi) => { activate: ((context: ExtensionContext) => void | Promise<void>) | null; deactivate: (() => void | Promise<void>) | null };
  return runner(api);
}

export function loadDisabledExtensions(): string[] {
  return readIdList(DISABLED_KEY);
}

export function setExtensionEnabled(id: string, enabled: boolean) {
  const disabled = new Set(loadDisabledExtensions());
  if (enabled) disabled.delete(id);
  else disabled.add(id);
  writeJson(DISABLED_KEY, [...disabled]);
}

export function loadDenials(): Record<string, string[]> {
  if (typeof localStorage === "undefined") return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(DENIAL_KEY) ?? "{}") as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const denials: Record<string, string[]> = {};
    for (const [id, permissions] of Object.entries(parsed)) {
      if (!isExtensionId(id) || !Array.isArray(permissions)) continue;
      denials[id] = permissions.filter((item) => typeof item === "string");
    }
    return denials;
  } catch {
    return {};
  }
}

export function setPermissionDenied(id: string, permission: string, denied: boolean) {
  const denials = loadDenials();
  const next = new Set(denials[id] ?? []);
  if (denied) next.add(permission);
  else next.delete(permission);
  denials[id] = [...next];
  writeJson(DENIAL_KEY, denials);
}

export function advertisedCommands(): { id: string; title: string }[] {
  const items: { id: string; title: string }[] = [];
  for (const runtime of runtimes.values()) {
    if (runtime.activated) continue;
    for (const command of runtime.manifest.contributes?.commands ?? []) items.push(command);
  }
  return items;
}

export async function activateInstalledExtensions(io: ExtensionIo): Promise<LoadedExtension[]> {
  await unloadInstalledExtensions();
  activeIo = io;
  const disabled = new Set(io.disabled ?? loadDisabledExtensions());
  const denials = io.denials ?? loadDenials();
  let installed: InstalledExtension[] = [];
  try {
    installed = await io.list();
  } catch (error) {
    publishSurface();
    return [failedList(message(error))];
  }
  const sources = [];
  for (const item of installed) {
    const record = emptyRecord(item);
    records.set(item.id, record);
    let manifest: ExtensionManifest | null = null;
    let error = "";
    try {
      manifest = readManifest(JSON.parse(await io.read(item.id, "extension.json")));
      if (manifest.id !== item.id) throw new Error("extension id does not match its folder");
    } catch (caught) {
      error = message(caught);
      manifest = null;
    }
    if (manifest) {
      record.name = manifest.name;
      record.description = manifest.description;
      record.version = manifest.version;
      record.publisher = manifest.publisher;
      record.categories = manifest.categories;
      record.permissions = manifest.permissions;
      record.commands = manifest.contributes?.commands ?? [];
      record.snippets = (manifest.contributes?.snippets ?? []).map((snippet) => ({ language: snippet.language, label: snippet.label }));
      record.keybindings = manifest.contributes?.keybindings ?? [];
      record.theme = manifest.theme ?? "";
    }
    record.denied = denials[item.id] ?? [];
    record.enabled = !disabled.has(item.id);
    sources.push({ id: item.id, manifest, error, enabled: record.enabled });
  }
  const planned = planExtensions(sources);
  for (const entry of planned) {
    const record = records.get(entry.id);
    if (!record) continue;
    if (entry.error) record.error = entry.error;
    if (entry.sequence < 0 || !entry.manifest) continue;
    const runtime = createRuntime(entry.manifest, record, denials[entry.id] ?? [], installed.find((item) => item.id === entry.id));
    runtimes.set(entry.id, runtime);
    await contributeManifest(runtime);
  }
  const startup = planned.filter((entry) => entry.startup && entry.sequence >= 0).sort((left, right) => left.sequence - right.sequence);
  for (const entry of startup) await activateRuntime(entry.id);
  publishSurface();
  stampLogs();
  return installed.map((item) => records.get(item.id) ?? emptyRecord(item));
}

export async function activateForLanguage(languageId: string): Promise<LoadedExtension[]> {
  const started: LoadedExtension[] = [];
  for (const runtime of [...runtimes.values()]) {
    if (runtime.activated || !runtime.manifest.activationEvents.includes(`onLanguage:${languageId}`)) continue;
    const record = await activateRuntime(runtime.manifest.id);
    if (record) started.push(record);
  }
  if (started.length > 0) {
    publishSurface();
    stampLogs();
  }
  return started;
}

export async function activateForCommand(commandId: string): Promise<LoadedExtension[]> {
  const started: LoadedExtension[] = [];
  for (const runtime of [...runtimes.values()]) {
    if (runtime.activated) continue;
    const contributed = runtime.manifest.contributes?.commands?.some((command) => command.id === commandId) ?? false;
    const declared = runtime.manifest.activationEvents.includes(`onCommand:${commandId}`);
    if (!contributed && !declared) continue;
    const record = await activateRuntime(runtime.manifest.id);
    if (record) started.push(record);
  }
  if (started.length > 0) {
    publishSurface();
    stampLogs();
  }
  return started;
}

export async function unloadInstalledExtensions() {
  for (const id of [...runtimes.keys()]) await unloadOne(id);
  records.clear();
  logs.clear();
  commandOwners.clear();
  snippetSets.clear();
  bindingSets.clear();
  clearOpenFileHandlers();
  publishSurface();
  activeIo = null;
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

function createRuntime(manifest: ExtensionManifest, record: LoadedExtension, denials: string[], item: InstalledExtension | undefined): Runtime {
  return {
    manifest,
    record,
    subscriptions: [],
    activated: false,
    deactivate: null,
    denials,
    paths: {
      extensionPath: item?.path || manifest.id,
      storagePath: item?.storagePath || `${manifest.id}/storage`,
      globalStoragePath: item?.globalStoragePath || `${manifest.id}/global`,
    },
  };
}

async function contributeManifest(runtime: Runtime) {
  const manifest = runtime.manifest;
  const api = apiFor(runtime);
  if (manifest.contributes?.snippets?.length) {
    snippetSets.set(manifest.id, manifest.contributes.snippets);
    runtime.subscriptions.push({
      dispose() {
        snippetSets.delete(manifest.id);
      },
    });
  }
  if (manifest.contributes?.keybindings?.length) {
    bindingSets.set(manifest.id, manifest.contributes.keybindings);
    runtime.subscriptions.push({
      dispose() {
        bindingSets.delete(manifest.id);
      },
    });
  }
  for (const language of manifest.contributes?.languages ?? []) {
    const bundled = bundledLanguage(language.language);
    if (!bundled || !language.id || !language.name) continue;
    registerExtension({
      id: manifest.id,
      languages: [{ id: language.id, name: language.name, extensions: language.extensions, tokenizer: bundled.tokenizer }],
    });
    runtime.subscriptions.push({
      dispose() {
        removeLanguage(manifest.id, language.id);
      },
    });
  }
  if (manifest.theme && activeIo) await readTheme(runtime, api);
}

async function readTheme(runtime: Runtime, api: ExtensionApi) {
  if (!runtime.manifest.theme || !activeIo) return;
  try {
    const theme = parseTheme(JSON.parse(await activeIo.read(runtime.manifest.id, runtime.manifest.theme)));
    if (!theme) {
      runtime.record.error = runtime.record.error || "invalid theme";
      return;
    }
    api.registerTheme(theme);
  } catch (error) {
    runtime.record.error = runtime.record.error || message(error);
  }
}

async function activateRuntime(id: string): Promise<LoadedExtension | null> {
  const runtime = runtimes.get(id);
  if (!runtime || runtime.activated) return runtime?.record ?? null;
  runtime.activated = true;
  for (const dependency of Object.keys(runtime.manifest.extensionDependencies)) {
    if (runtimes.has(dependency)) await activateRuntime(dependency);
  }
  const api = apiFor(runtime);
  const context = extensionContext(runtime);
  try {
    if (runtime.manifest.main) {
      if (!activeIo) throw new Error("extension host is not running");
      const source = await activeIo.read(runtime.manifest.id, runtime.manifest.main);
      const hooks = runExtensionScript(source, api);
      runtime.deactivate = hooks.deactivate;
      if (hooks.activate) await hooks.activate(context);
    }
  } catch (error) {
    runtime.activated = false;
    runtime.record.error = message(error);
    logLine(id, "error", runtime.record.error);
    runtime.record.logs = currentLogs(id);
    await unloadOne(id);
    return runtime.record;
  }
  runtime.record.logs = currentLogs(id);
  return runtime.record;
}

async function unloadOne(id: string) {
  const runtime = runtimes.get(id);
  if (!runtime) return;
  try {
    await runtime.deactivate?.();
  } catch (error) {
    logLine(id, "error", message(error));
  }
  for (const subscription of [...runtime.subscriptions]) {
    try {
      subscription.dispose();
    } catch (error) {
      logLine(id, "error", message(error));
    }
  }
  unregisterExtension(id);
  clearProviders(id);
  clearOpenFileHandlers(id);
  snippetSets.delete(id);
  bindingSets.delete(id);
  for (const [commandId, owner] of commandOwners) {
    if (owner === id) commandOwners.delete(commandId);
  }
  runtimes.delete(id);
}

function apiFor(runtime: Runtime): ExtensionApi {
  const extensionId = runtime.manifest.id;
  const track = (dispose: () => void): Disposable => {
    let spent = false;
    const disposable = {
      dispose() {
        if (spent) return;
        spent = true;
        dispose();
      },
    };
    runtime.subscriptions.push(disposable);
    return disposable;
  };
  const permission = (name: ExtensionPermission) => {
    if (!runtime.manifest.permissions.includes(name) || runtime.denials.includes(name)) {
      throw new Error(`permission denied: ${name}`);
    }
  };
  const provider = (kind: ProviderKind, languageId: string, register: () => void) => {
    if (!languageId) throw new Error(`invalid ${kind} provider`);
    register();
    return track(() => dropProvider(kind, extensionId, languageId));
  };
  return {
    registerTheme(theme) {
      const parsed = parseTheme(theme);
      if (!parsed) throw new Error("invalid theme");
      registerExtension({ id: extensionId, themes: [parsed] });
      return track(() => removeTheme(extensionId, parsed.id));
    },
    registerCommand(command) {
      if (!command || typeof command.id !== "string" || typeof command.title !== "string" || typeof command.run !== "function") {
        throw new Error("invalid command");
      }
      const owner = commandOwners.get(command.id);
      if (owner && owner !== extensionId) {
        logLine(owner, "warn", `command ${command.id} was replaced by ${extensionId}`);
        logLine(extensionId, "warn", `command ${command.id} replaced a command from ${owner}`);
      }
      commandOwners.set(command.id, extensionId);
      registerExtension({ id: extensionId, commands: [command] });
      return track(() => {
        if (commandOwners.get(command.id) === extensionId) commandOwners.delete(command.id);
        removeCommand(extensionId, command.id);
      });
    },
    registerFormatter(formatter) {
      if (!formatter || typeof formatter.languageId !== "string" || typeof formatter.format !== "function") {
        throw new Error("invalid formatter");
      }
      registerExtension({ id: extensionId, formatters: [formatter] });
      return track(() => removeFormatter(extensionId, formatter.languageId));
    },
    registerLanguage(language) {
      const contribution = languageContribution(language);
      registerExtension({ id: extensionId, languages: [contribution] });
      return track(() => removeLanguage(extensionId, contribution.id));
    },
    registerCompletionProvider(entry) {
      if (!entry || typeof entry.provide !== "function") throw new Error("invalid completion provider");
      return provider("completion", entry.languageId, () => registerEngineCompletion({ id: extensionId, languageId: entry.languageId, provide: entry.provide }));
    },
    registerDiagnosticProvider(entry) {
      if (!entry || typeof entry.provide !== "function") throw new Error("invalid diagnostic provider");
      return provider("diagnostic", entry.languageId, () => registerEngineDiagnostic({ id: extensionId, languageId: entry.languageId, provide: entry.provide }));
    },
    registerHoverProvider: bindProvider(extensionId, "hover", registerHoverProvider, provider),
    registerSignatureProvider: bindProvider(extensionId, "signature", registerSignatureProvider, provider),
    registerSymbolProvider: bindProvider(extensionId, "symbol", registerSymbolProvider, provider),
    registerCodeActionProvider: bindProvider(extensionId, "codeAction", registerCodeActionProvider, provider),
    registerInlayProvider: bindProvider(extensionId, "inlay", registerInlayProvider, provider),
    registerSemanticTokenProvider: bindProvider(extensionId, "semantic", registerSemanticTokenProvider, provider),
    registerRenameProvider: bindProvider(extensionId, "rename", registerRenameProvider, provider),
    registerFoldProvider: bindProvider(extensionId, "fold", registerFoldProvider, provider),
    onOpenFile(handler) {
      if (typeof handler !== "function") throw new Error("invalid open handler");
      const item = { id: extensionId, run: handler };
      openFileHandlers.push(item);
      return track(() => {
        const index = openFileHandlers.indexOf(item);
        if (index >= 0) openFileHandlers.splice(index, 1);
      });
    },
    workspace: {
      async readFile(path) {
        permission("workspace.read");
        if (!activeIo?.readWorkspace) throw new Error("workspace is unavailable");
        return activeIo.readWorkspace(extensionId, path);
      },
      async writeFile(path, contents) {
        permission("workspace.write");
        if (!activeIo?.writeWorkspace) throw new Error("workspace is unavailable");
        await activeIo.writeWorkspace(extensionId, path, contents);
      },
    },
  };
}

function extensionContext(runtime: Runtime): ExtensionContext {
  return {
    subscriptions: runtime.subscriptions,
    extensionPath: runtime.paths.extensionPath,
    storagePath: runtime.paths.storagePath,
    globalStoragePath: runtime.paths.globalStoragePath,
    logger: {
      info: (entry) => logLine(runtime.manifest.id, "info", String(entry)),
      warn: (entry) => logLine(runtime.manifest.id, "warn", String(entry)),
      error: (entry) => logLine(runtime.manifest.id, "error", String(entry)),
    },
  };
}

function bindProvider<T extends { languageId: string; provide: unknown }>(
  extensionId: string,
  kind: ProviderKind,
  register: (provider: T & { id: string }) => void,
  provider: (kind: ProviderKind, languageId: string, register: () => void) => Disposable,
) {
  return (entry: Omit<T, "id">) => {
    if (!entry || typeof entry.languageId !== "string" || typeof entry.provide !== "function") {
      throw new Error(`invalid ${kind} provider`);
    }
    return provider(kind, entry.languageId, () => register({ ...entry, id: extensionId } as T & { id: string }));
  };
}

function publishSurface() {
  setExtraSnippets([...snippetSets.values()].flat());
  setExtensionBindings([...bindingSets.values()].flat());
}

function stampLogs() {
  for (const [id, record] of records) record.logs = currentLogs(id);
}

function currentLogs(id: string): string[] {
  return [...(logs.get(id) ?? [])];
}

function logLine(id: string, level: string, entry: string) {
  const lines = logs.get(id) ?? [];
  lines.push(`${level}: ${entry}`);
  if (lines.length > LOG_LIMIT) lines.splice(0, lines.length - LOG_LIMIT);
  logs.set(id, lines);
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

function emptyRecord(item: InstalledExtension): LoadedExtension {
  return {
    id: item.id,
    name: item.name,
    description: "",
    version: "",
    publisher: "",
    categories: [],
    permissions: [],
    denied: [],
    enabled: true,
    error: "",
    commands: [],
    snippets: [],
    keybindings: [],
    theme: "",
    logs: [],
  };
}

function failedList(error: string): LoadedExtension {
  return { ...emptyRecord({ id: "extensions", name: "Extensions" }), enabled: false, error };
}

function readIdList(key: string): string[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id) => typeof id === "string" && isExtensionId(id));
  } catch {
    return [];
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof localStorage !== "undefined") localStorage.setItem(key, JSON.stringify(value));
}

function message(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
