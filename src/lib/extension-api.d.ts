/**
 * Public contract for Quark extensions, API 1.0.0.
 * This is the surface a package may call. It is not a sandbox.
 * An extension script runs in the editor window, so permissions apply only
 * to the methods below. They do not stop a script from using the page itself.
 */
export interface Disposable {
  dispose(): void;
}

export interface ExtensionContext {
  subscriptions: Disposable[];
  extensionPath: string;
  storagePath: string;
  globalStoragePath: string;
  logger: Logger;
}

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface CommandContext {
  path: string | null;
  languageId: string | null;
  getContent(): string;
  setContent(text: string): void;
}

export interface QuarkApi {
  registerCommand(command: { id: string; title: string; run: (context: CommandContext) => void | Promise<void> }): Disposable;
  registerLanguage(language: Record<string, unknown>): Disposable;
  registerTheme(theme: Record<string, unknown>): Disposable;
  registerFormatter(formatter: { languageId: string; format: (source: string) => string | Promise<string> }): Disposable;
  registerCompletionProvider(provider: { languageId: string; provide: (context: Record<string, unknown>) => unknown }): Disposable;
  registerDiagnosticProvider(provider: { languageId: string; provide: (text: string) => unknown }): Disposable;
  registerHoverProvider(provider: { languageId: string; provide: (context: Record<string, unknown>) => unknown }): Disposable;
  registerSignatureProvider(provider: { languageId: string; provide: (context: Record<string, unknown>) => unknown }): Disposable;
  registerSymbolProvider(provider: { languageId: string; provide: (text: string) => unknown }): Disposable;
  registerCodeActionProvider(provider: { languageId: string; provide: (context: Record<string, unknown>) => unknown }): Disposable;
  registerInlayProvider(provider: { languageId: string; provide: (context: Record<string, unknown>) => unknown }): Disposable;
  registerSemanticTokenProvider(provider: { languageId: string; provide: (context: Record<string, unknown>) => unknown }): Disposable;
  registerRenameProvider(provider: { languageId: string; provide: (context: Record<string, unknown>) => unknown }): Disposable;
  registerFoldProvider(provider: { languageId: string; provide: (text: string) => unknown }): Disposable;
  onOpenFile(handler: (context: CommandContext) => void): Disposable;
  workspace: {
    readFile(path: string): Promise<string>;
    writeFile(path: string, contents: string): Promise<void>;
  };
}

export function activate(context: ExtensionContext): void | Promise<void>;
export function deactivate(): void | Promise<void>;
