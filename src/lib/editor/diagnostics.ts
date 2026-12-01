import type { Diagnostic } from "@codemirror/lint";
import { syntaxTree } from "@codemirror/language";
import type { EditorState, Text } from "@codemirror/state";
import type { LspDiagnostic } from "$lib/api";

export function editorDiagnostics(doc: Text, items: readonly LspDiagnostic[]): Diagnostic[] {
  const marks: Diagnostic[] = [];
  for (const item of items) {
    const range = diagnosticSpan(doc, item);
    if (!range) continue;
    marks.push({
      from: range.from,
      to: range.to,
      severity: markSeverity(item.severity),
      message: item.message,
    });
  }
  return marks;
}

export function syntaxDiagnostics(state: EditorState): Diagnostic[] {
  const marks: Diagnostic[] = [];
  syntaxTree(state).iterate({
    enter(node) {
      if (!node.type.isError) return;
      const from = node.from;
      const to = Math.min(node.to, from + 80);
      if (to <= from) return;
      if (state.doc.lineAt(from).number !== state.doc.lineAt(Math.min(to, state.doc.length)).number) return;
      marks.push({ from, to, severity: "error", message: "Syntax error" });
    },
  });
  return marks;
}

export function underlineDiagnostics(state: EditorState, items: readonly LspDiagnostic[]): Diagnostic[] {
  const reported = editorDiagnostics(state.doc, items);
  const syntax = syntaxDiagnostics(state).filter((mark) => !reported.some((item) => rangesOverlap(mark, item)));
  return [...reported, ...syntax];
}

export function sameDiagnostics(left: readonly Diagnostic[], right: readonly Diagnostic[]): boolean {
  if (left.length !== right.length) return false;
  return left.every(
    (item, index) =>
      item.from === right[index]?.from &&
      item.to === right[index]?.to &&
      item.severity === right[index]?.severity &&
      item.message === right[index]?.message,
  );
}

function diagnosticSpan(doc: Text, item: LspDiagnostic): { from: number; to: number } | null {
  if (item.line < 1 || item.line > doc.lines) return null;
  const start = doc.line(item.line);
  const end = doc.line(Math.min(doc.lines, Math.max(item.line, item.endLine ?? item.line)));
  const from = clamp(start.from + item.character, start.from, start.to);
  let to = clamp(end.from + (item.endCharacter ?? item.character), end.from, end.to);
  if (to <= from) to = expandToken(doc, start, from);
  if (to <= from || from > doc.length) return null;
  return { from, to: Math.min(doc.length, to) };
}

function expandToken(doc: Text, line: { from: number; to: number }, from: number): number {
  let to = Math.min(line.to, from + 1);
  if (to <= from || !/[\w$]/.test(doc.sliceString(from, to))) return to;
  while (to < line.to && /[\w$]/.test(doc.sliceString(to, to + 1))) to += 1;
  return to;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function markSeverity(severity: number): Diagnostic["severity"] {
  if (severity === 2) return "warning";
  if (severity === 3) return "info";
  if (severity === 4) return "hint";
  return "error";
}

function rangesOverlap(left: Diagnostic, right: Diagnostic): boolean {
  return left.from < right.to && right.from < left.to;
}
