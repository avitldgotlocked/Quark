export type LspPosition = { line: number; character: number };

export type LspRange = { start: LspPosition; end: LspPosition };

export type LspTextEdit = { range: LspRange; newText: string };

export function positionToOffset(text: string, position: LspPosition): number {
  let line = 0;
  let offset = 0;
  while (line < position.line && offset < text.length) {
    const next = text.indexOf("\n", offset);
    if (next < 0) return text.length;
    offset = next + 1;
    line += 1;
  }
  const lineEnd = text.indexOf("\n", offset);
  const end = lineEnd < 0 ? text.length : lineEnd;
  const contentEnd = text[end - 1] === "\r" ? end - 1 : end;
  return Math.min(contentEnd, offset + Math.max(0, position.character));
}

export function applyTextEdits(text: string, edits: LspTextEdit[]): string {
  const ordered = edits
    .map((edit) => ({
      from: positionToOffset(text, edit.range.start),
      to: positionToOffset(text, edit.range.end),
      insert: edit.newText,
    }))
    .sort((left, right) => right.from - left.from);
  let next = text;
  for (const edit of ordered) {
    next = next.slice(0, edit.from) + edit.insert + next.slice(edit.to);
  }
  return next;
}

export function workspaceChanges(edit: unknown): { uri: string; edits: LspTextEdit[] }[] {
  if (!edit || typeof edit !== "object") return [];
  const source = edit as { changes?: Record<string, LspTextEdit[]>; documentChanges?: unknown[] };
  const grouped: { uri: string; edits: LspTextEdit[] }[] = [];
  if (source.changes) {
    for (const [uri, edits] of Object.entries(source.changes)) {
      if (Array.isArray(edits)) grouped.push({ uri, edits });
    }
  }
  for (const change of source.documentChanges ?? []) {
    if (!change || typeof change !== "object") continue;
    const documentChange = change as { textDocument?: { uri?: string }; edits?: LspTextEdit[] };
    if (documentChange.textDocument?.uri && Array.isArray(documentChange.edits)) {
      grouped.push({ uri: documentChange.textDocument.uri, edits: documentChange.edits });
    }
  }
  return grouped;
}
