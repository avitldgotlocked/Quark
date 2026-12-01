export type SymbolItem = { name: string; line: number; endLine: number; depth: number; kind?: string };

export type Crumb = { name: string; line: number; endLine: number };

export type CodeLocation = { path: string; line: number };

export function flattenSymbols(value: unknown, depth = 0): SymbolItem[] {
  if (!Array.isArray(value)) return [];
  const items: SymbolItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const symbol = entry as {
      name?: unknown;
      kind?: unknown;
      range?: { start?: { line?: number }; end?: { line?: number } };
      location?: { range?: { start?: { line?: number }; end?: { line?: number } } };
      children?: unknown;
    };
    const line = symbol.range?.start?.line ?? symbol.location?.range?.start?.line;
    const end = symbol.range?.end?.line ?? symbol.location?.range?.end?.line;
    if (typeof symbol.name === "string" && typeof line === "number") {
      items.push({
        name: symbol.name,
        line: line + 1,
        endLine: typeof end === "number" ? end + 1 : line + 1,
        depth,
        kind: symbolKindLabel(symbol.kind),
      });
    }
    if (Array.isArray(symbol.children)) items.push(...flattenSymbols(symbol.children, depth + 1));
  }
  return items;
}

export function breadcrumbAt(symbols: SymbolItem[], line: number): Crumb[] {
  return symbols
    .filter((symbol) => symbol.line <= line && line <= symbol.endLine)
    .map((symbol) => ({ name: symbol.name, line: symbol.line, endLine: symbol.endLine }));
}

export function indentTrail(text: string, lineNumber: number): Crumb[] {
  const lines = text.split(/\r?\n/);
  const target = lines[lineNumber - 1] ?? "";
  let indentLimit = indentWidth(target);
  const trail: Crumb[] = [];
  for (let index = lineNumber - 2; index >= 0; index -= 1) {
    const line = lines[index] ?? "";
    if (!line.trim()) continue;
    const indent = indentWidth(line);
    if (indent < indentLimit) {
      trail.unshift({ name: line.trim().slice(0, 80), line: index + 1, endLine: lineNumber });
      indentLimit = indent;
      if (trail.length >= 8) break;
    }
  }
  return trail;
}

export function outlineFromSource(text: string, languageId: string): SymbolItem[] {
  const lines = text.split(/\r?\n/);
  if (languageId === "markdown") return markdownOutline(lines);
  const found: { name: string; kind?: string; line: number; indent: number }[] = [];
  lines.forEach((line, index) => {
    const declared = declarationLabel(line, languageId);
    if (!declared) return;
    found.push({ name: declared.name, kind: declared.kind, line: index + 1, indent: indentWidth(line) });
  });
  const stack: number[] = [];
  const items: SymbolItem[] = found.map((item) => {
    while (stack.length > 0 && stack[stack.length - 1] >= item.indent) stack.pop();
    const depth = stack.length;
    stack.push(item.indent);
    return { name: item.name, kind: item.kind, line: item.line, endLine: lines.length, depth };
  });
  for (let index = 0; index < items.length; index += 1) {
    const current = items[index];
    const next = items.slice(index + 1).find((candidate) => candidate.depth <= current.depth);
    current.endLine = next ? next.line - 1 : lines.length;
  }
  return items;
}

function markdownOutline(lines: string[]): SymbolItem[] {
  const found: { name: string; line: number; level: number }[] = [];
  lines.forEach((line, index) => {
    const match = /^(#{1,6})\s+(\S.*)$/.exec(line.trim());
    if (!match?.[1] || !match[2]) return;
    found.push({ name: match[2].trim(), line: index + 1, level: match[1].length });
  });
  return found.map((item, index) => {
    const next = found.slice(index + 1).find((candidate) => candidate.level <= item.level);
    return {
      name: item.name,
      kind: "heading",
      line: item.line,
      endLine: next ? next.line - 1 : lines.length,
      depth: item.level - 1,
    };
  });
}

function declarationLabel(line: string, languageId: string): { name: string; kind: string } | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) return null;
  if (languageId === "css" || languageId === "scss" || languageId === "less") {
    if (!trimmed.endsWith("{") || trimmed.startsWith("@")) return null;
    return { name: trimmed.replace(/\s*\{\s*$/, "").slice(0, 80), kind: "rule" };
  }
  if (languageId === "html" || languageId === "xml" || languageId === "svg") {
    const heading = /^<h([1-6])\b[^>]*>([^<]+)/i.exec(trimmed);
    return heading?.[2] ? { name: heading[2].trim().slice(0, 80), kind: `h${heading[1]}` } : null;
  }
  const declared =
    /^(?:pub(?:\([^)]*\))?\s+)?(?:export\s+|default\s+|async\s+|unsafe\s+|static\s+|abstract\s+|final\s+|override\s+|private\s+|protected\s+|public\s+)*(function\*?|func|fn|def|class|struct|enum|interface|trait|impl|type|module|namespace|protocol|extension|constructor)\s+([A-Za-z_$][\w$]*)/.exec(
      trimmed,
    );
  if (declared?.[1] && declared[2]) return { name: declared[2], kind: shortKind(declared[1]) };
  const binding = /^(?:export\s+)?(const|let|var)\s+([A-Za-z_$][\w$]*)/.exec(trimmed);
  if (binding?.[1] && binding[2]) return { name: binding[2], kind: binding[1] === "const" ? "const" : "var" };
  return null;
}

function shortKind(keyword: string): string {
  if (keyword === "function" || keyword === "function*" || keyword === "fn" || keyword === "func" || keyword === "def") return "fn";
  if (keyword === "constructor") return "new";
  return keyword;
}

function symbolKindLabel(kind: unknown): string | undefined {
  if (typeof kind !== "number") return undefined;
  const labels: Record<number, string> = {
    5: "class",
    6: "method",
    8: "field",
    9: "new",
    10: "enum",
    11: "interface",
    12: "fn",
    13: "var",
    14: "const",
    23: "struct",
  };
  return labels[kind];
}

function indentWidth(line: string): number {
  let width = 0;
  for (const char of line) {
    if (char === " ") width += 1;
    else if (char === "\t") width += 2;
    else break;
  }
  return width;
}

export function lineEnding(text: string): "CRLF" | "LF" {
  return text.includes("\r\n") ? "CRLF" : "LF";
}

export function codeLocations(value: unknown, uriToPath: (uri: string) => string): CodeLocation[] {
  const entries = Array.isArray(value) ? value : value ? [value] : [];
  const locations: CodeLocation[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const location = "targetUri" in entry ? entry : "uri" in entry ? entry : "location" in entry ? entry.location : null;
    if (!location || typeof location !== "object") continue;
    const uri = "targetUri" in location ? location.targetUri : "uri" in location ? location.uri : "";
    const range =
      "targetRange" in location
        ? location.targetRange
        : "range" in location
          ? location.range
          : null;
    const line =
      range && typeof range === "object" && "start" in range && range.start && typeof range.start === "object"
        ? (range.start as { line?: number }).line
        : undefined;
    if (typeof uri === "string" && typeof line === "number") {
      locations.push({ path: uriToPath(uri), line: line + 1 });
    }
  }
  return locations;
}

export function retargetPath(path: string, from: string, to: string): string {
  const current = path.replace(/\\/g, "/");
  const source = from.replace(/\\/g, "/");
  if (current.toLowerCase() === source.toLowerCase()) return to;
  const prefix = source.endsWith("/") ? source : `${source}/`;
  if (!current.toLowerCase().startsWith(prefix.toLowerCase())) return path;
  return to + path.slice(from.length);
}
