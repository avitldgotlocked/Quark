export type DiagnosticSeverity = "error" | "warning" | "info" | "hint";

export type Diagnostic = {
  from: number;
  to: number;
  message: string;
  severity: DiagnosticSeverity;
  source?: string;
  code?: string;
};

export type CompletionItem = {
  label: string;
  detail?: string;
  insertText?: string;
  filterText?: string;
  type?: string;
  documentation?: string;
  range?: { from: number; to: number };
};

export type CompletionContext = {
  text: string;
  offset: number;
  explicit: boolean;
  languageId: string;
};

export type CompletionProvider = {
  id: string;
  languageId: string;
  provide: (context: CompletionContext) => CompletionItem[] | Promise<CompletionItem[]>;
};

export type DiagnosticProvider = {
  id: string;
  languageId: string;
  provide: (text: string) => Diagnostic[] | Promise<Diagnostic[]>;
};

const completionProviders: CompletionProvider[] = [];
const diagnosticProviders: DiagnosticProvider[] = [];

export function registerCompletionProvider(provider: CompletionProvider) {
  const index = completionProviders.findIndex((item) => item.id === provider.id && item.languageId === provider.languageId);
  if (index >= 0) completionProviders.splice(index, 1, provider);
  else completionProviders.push(provider);
}

export function registerDiagnosticProvider(provider: DiagnosticProvider) {
  const index = diagnosticProviders.findIndex((item) => item.id === provider.id && item.languageId === provider.languageId);
  if (index >= 0) diagnosticProviders.splice(index, 1, provider);
  else diagnosticProviders.push(provider);
}

export type ProviderKind =
  | "completion"
  | "diagnostic"
  | "hover"
  | "signature"
  | "symbol"
  | "codeAction"
  | "inlay"
  | "semantic"
  | "rename"
  | "fold";

export function dropProvider(kind: ProviderKind, id: string, languageId: string) {
  const items = providersForKind(kind);
  const index = items.findIndex((item) => item.id === id && item.languageId === languageId);
  if (index >= 0) items.splice(index, 1);
}

export function clearProviders(id?: string) {
  drop(completionProviders, id);
  drop(diagnosticProviders, id);
  drop(hoverProviders, id);
  drop(signatureProviders, id);
  drop(symbolProviders, id);
  drop(codeActionProviders, id);
  drop(inlayProviders, id);
  drop(semanticProviders, id);
  drop(renameProviders, id);
  drop(foldProviders, id);
}

export function completionProvidersFor(languageId: string): CompletionProvider[] {
  return completionProviders.filter((provider) => provider.languageId === languageId || provider.languageId === "*");
}

export function diagnosticProvidersFor(languageId: string): DiagnosticProvider[] {
  return diagnosticProviders.filter((provider) => provider.languageId === languageId || provider.languageId === "*");
}

export function wordAt(text: string, offset: number, pattern?: RegExp): { from: number; to: number; text: string } {
  const at = Math.min(Math.max(0, offset), text.length);
  const found = pattern ? patternMatch(text, at, pattern) : null;
  if (found) return { from: found.from, to: at, text: text.slice(found.from, at) };
  let from = at;
  while (from > 0 && /[\w$]/.test(text[from - 1] ?? "")) from -= 1;
  return { from, to: at, text: text.slice(from, at) };
}

export function wordAround(text: string, offset: number, pattern?: RegExp): { from: number; to: number; text: string } {
  const at = Math.min(Math.max(0, offset), text.length);
  const found = pattern ? patternMatch(text, at, pattern) : null;
  if (found) return { from: found.from, to: found.to, text: text.slice(found.from, found.to) };
  let from = at;
  let to = at;
  while (from > 0 && /[\w$]/.test(text[from - 1] ?? "")) from -= 1;
  while (to < text.length && /[\w$]/.test(text[to] ?? "")) to += 1;
  return { from, to, text: text.slice(from, to) };
}

export function wordOccurrences(text: string, needle: string): { from: number; to: number }[] {
  if (!needle) return [];
  const matches: { from: number; to: number }[] = [];
  let index = 0;
  while (matches.length < 200) {
    const found = text.indexOf(needle, index);
    if (found < 0) break;
    const before = found > 0 && /[\w$]/.test(text[found - 1] ?? "");
    const after = found + needle.length < text.length && /[\w$]/.test(text[found + needle.length] ?? "");
    if (!before && !after) matches.push({ from: found, to: found + needle.length });
    index = found + needle.length;
  }
  return matches;
}

function patternMatch(text: string, offset: number, pattern: RegExp): { from: number; to: number } | null {
  const expression = new RegExp(pattern.source, `${pattern.flags.replace(/g/g, "")}g`);
  const lineStart = text.lastIndexOf("\n", Math.max(0, offset - 1)) + 1;
  const lineBreak = text.indexOf("\n", offset);
  const lineEnd = lineBreak < 0 ? text.length : lineBreak;
  const line = text.slice(lineStart, lineEnd);
  const column = offset - lineStart;
  let match: RegExpExecArray | null;
  while ((match = expression.exec(line))) {
    const from = match.index;
    const to = from + match[0].length;
    if (column >= from && column <= to) return { from: lineStart + from, to: lineStart + to };
    if (match[0].length === 0) expression.lastIndex += 1;
  }
  return null;
}

export function rankCompletions(items: CompletionItem[], prefix: string): CompletionItem[] {
  if (!prefix) return items.slice();
  const needle = prefix.toLowerCase();
  const ranked = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => (item.filterText || item.label).toLowerCase().startsWith(needle));
  ranked.sort((left, right) => {
    const leftKey = left.item.filterText || left.item.label;
    const rightKey = right.item.filterText || right.item.label;
    const leftExact = leftKey.startsWith(prefix) ? 0 : 1;
    const rightExact = rightKey.startsWith(prefix) ? 0 : 1;
    return leftExact - rightExact || left.index - right.index;
  });
  return ranked.map(({ item }) => item);
}

export function acceptCompletion(text: string, offset: number, item: CompletionItem): { from: number; to: number; insert: string } {
  if (item.range) return { from: item.range.from, to: item.range.to, insert: item.insertText || item.label };
  const word = wordAt(text, offset);
  return { from: word.from, to: Math.max(word.to, offset), insert: item.insertText || item.label };
}

export function lineOfOffset(text: string, offset: number): number {
  let line = 1;
  const end = Math.min(Math.max(0, offset), text.length);
  for (let index = 0; index < end; index += 1) {
    if (text.charCodeAt(index) === 10) line += 1;
  }
  return line;
}

export type LspCompletion = {
  label?: string;
  filterText?: string;
  insertText?: string;
  detail?: string;
  documentation?: string | { value?: string };
  textEdit?: { newText?: string };
};

export function completionFromLsp(item: LspCompletion): CompletionItem {
  const label = item.label || item.insertText || item.textEdit?.newText || "";
  const documentation = typeof item.documentation === "string" ? item.documentation : item.documentation?.value;
  return {
    label,
    filterText: item.filterText || label,
    detail: item.detail,
    documentation,
    insertText: item.textEdit?.newText || item.insertText || label,
    type: "text",
  };
}

export type HoverProvider = {
  id: string;
  languageId: string;
  provide: (context: { text: string; offset: number; languageId: string }) => string | null | Promise<string | null>;
};

export type SignatureProvider = {
  id: string;
  languageId: string;
  provide: (context: { text: string; offset: number; languageId: string }) => string | null | Promise<string | null>;
};

export type SymbolInfo = { name: string; line: number; endLine?: number; kind?: string };

export type SymbolProvider = {
  id: string;
  languageId: string;
  provide: (text: string) => SymbolInfo[] | Promise<SymbolInfo[]>;
};

export type CodeAction = { title: string; edits: { from: number; to: number; insert: string }[] };

export type CodeActionProvider = {
  id: string;
  languageId: string;
  provide: (context: { text: string; from: number; to: number; languageId: string }) => CodeAction[] | Promise<CodeAction[]>;
};

export type InlayProvider = {
  id: string;
  languageId: string;
  provide: (context: { text: string; from: number; to: number; languageId: string }) => { offset: number; text: string }[] | Promise<{ offset: number; text: string }[]>;
};

export type SemanticTokenProvider = {
  id: string;
  languageId: string;
  provide: (context: { text: string; from: number; to: number; languageId: string }) => { from: number; to: number; type: string }[] | Promise<{ from: number; to: number; type: string }[]>;
};

export type RenameProvider = {
  id: string;
  languageId: string;
  provide: (context: { text: string; offset: number; languageId: string }) => { from: number; to: number }[] | Promise<{ from: number; to: number }[]>;
};

export type FoldProvider = {
  id: string;
  languageId: string;
  provide: (text: string) => { start: number; end: number }[] | Promise<{ start: number; end: number }[]>;
};

type Registered = { id: string; languageId: string };

function store<T extends Registered>(items: T[], provider: T) {
  const index = items.findIndex((item) => item.id === provider.id && item.languageId === provider.languageId);
  if (index >= 0) items.splice(index, 1, provider);
  else items.push(provider);
}

function providersForKind(kind: ProviderKind): Registered[] {
  switch (kind) {
    case "completion":
      return completionProviders;
    case "diagnostic":
      return diagnosticProviders;
    case "hover":
      return hoverProviders;
    case "signature":
      return signatureProviders;
    case "symbol":
      return symbolProviders;
    case "codeAction":
      return codeActionProviders;
    case "inlay":
      return inlayProviders;
    case "semantic":
      return semanticProviders;
    case "rename":
      return renameProviders;
    case "fold":
      return foldProviders;
  }
}

function drop<T extends Registered>(items: T[], id?: string) {
  if (!id) {
    items.length = 0;
    return;
  }
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (items[index]?.id === id) items.splice(index, 1);
  }
}

function matching<T extends Registered>(items: T[], languageId: string): T[] {
  return items.filter((item) => item.languageId === languageId || item.languageId === "*");
}

const hoverProviders: HoverProvider[] = [];
const signatureProviders: SignatureProvider[] = [];
const symbolProviders: SymbolProvider[] = [];
const codeActionProviders: CodeActionProvider[] = [];
const inlayProviders: InlayProvider[] = [];
const semanticProviders: SemanticTokenProvider[] = [];
const renameProviders: RenameProvider[] = [];
const foldProviders: FoldProvider[] = [];

export function registerHoverProvider(provider: HoverProvider) {
  store(hoverProviders, provider);
}
export function registerSignatureProvider(provider: SignatureProvider) {
  store(signatureProviders, provider);
}
export function registerSymbolProvider(provider: SymbolProvider) {
  store(symbolProviders, provider);
}
export function registerCodeActionProvider(provider: CodeActionProvider) {
  store(codeActionProviders, provider);
}
export function registerInlayProvider(provider: InlayProvider) {
  store(inlayProviders, provider);
}
export function registerSemanticTokenProvider(provider: SemanticTokenProvider) {
  store(semanticProviders, provider);
}
export function registerRenameProvider(provider: RenameProvider) {
  store(renameProviders, provider);
}
export function registerFoldProvider(provider: FoldProvider) {
  store(foldProviders, provider);
}

export function hoverProvidersFor(languageId: string) {
  return matching(hoverProviders, languageId);
}
export function signatureProvidersFor(languageId: string) {
  return matching(signatureProviders, languageId);
}
export function symbolProvidersFor(languageId: string) {
  return matching(symbolProviders, languageId);
}
export function codeActionProvidersFor(languageId: string) {
  return matching(codeActionProviders, languageId);
}
export function inlayProvidersFor(languageId: string) {
  return matching(inlayProviders, languageId);
}
export function semanticProvidersFor(languageId: string) {
  return matching(semanticProviders, languageId);
}
export function renameProvidersFor(languageId: string) {
  return matching(renameProviders, languageId);
}
export function foldProvidersFor(languageId: string) {
  return matching(foldProviders, languageId);
}
