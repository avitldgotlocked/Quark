import type { Document } from "./document";
import type { Diagnostic, DiagnosticSeverity } from "./providers";

export type ReportedDiagnostic = {
  line: number;
  character: number;
  endLine?: number;
  endCharacter?: number;
  message: string;
  severity: number;
};

export function diagnosticsFromReport(doc: Document, items: readonly ReportedDiagnostic[]): Diagnostic[] {
  const marks: Diagnostic[] = [];
  for (const item of items) {
    const range = span(doc, item);
    if (!range) continue;
    marks.push({ ...range, severity: severity(item.severity), message: item.message });
  }
  return marks;
}

export function mergeDiagnostics(primary: readonly Diagnostic[], extra: readonly Diagnostic[]): Diagnostic[] {
  const added = extra.filter((mark) => !primary.some((item) => item.from < mark.to && mark.from < item.to));
  return [...primary, ...added];
}

function span(doc: Document, item: ReportedDiagnostic): { from: number; to: number } | null {
  if (item.line < 1 || item.line > doc.lineCount) return null;
  const start = doc.line(item.line);
  const end = doc.line(Math.min(doc.lineCount, Math.max(item.line, item.endLine ?? item.line)));
  const from = clamp(start.from + item.character, start.from, start.to);
  let to = clamp(end.from + (item.endCharacter ?? item.character), end.from, end.to);
  if (to <= from) to = expand(doc, start, from);
  if (to <= from || from > doc.length) return null;
  return { from, to: Math.min(doc.length, to) };
}

function expand(doc: Document, line: { from: number; to: number }, from: number): number {
  let to = Math.min(line.to, from + 1);
  if (to <= from || !/[\w$]/.test(doc.slice(from, to))) return to;
  while (to < line.to && /[\w$]/.test(doc.slice(to, to + 1))) to += 1;
  return to;
}

function severity(value: number): DiagnosticSeverity {
  if (value === 2) return "warning";
  if (value === 3) return "info";
  if (value === 4) return "hint";
  return "error";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
