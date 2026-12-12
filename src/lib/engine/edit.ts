import type { Document } from "./document";
import type { Range, Selection } from "./selection";
import { rangeEdges } from "./selection";
import type { LanguageBehavior } from "./stream";

const DEFAULT_BRACKETS: [string, string][] = [
  ["(", ")"],
  ["[", "]"],
  ["{", "}"],
  ['"', '"'],
  ["'", "'"],
];

const LINE_COMMENTS: Record<string, string> = {
  javascript: "//",
  jsx: "//",
  javascriptreact: "//",
  typescript: "//",
  tsx: "//",
  typescriptreact: "//",
  java: "//",
  c: "//",
  cpp: "//",
  csharp: "//",
  rust: "//",
  go: "//",
  php: "//",
  json: "//",
  python: "#",
  shell: "#",
  yaml: "#",
  toml: "#",
  ruby: "#",
  powershell: "#",
  perl: "#",
  r: "#",
  docker: "#",
  ini: ";",
};

export function commentPrefix(languageId: string): string | null {
  return LINE_COMMENTS[languageId] ?? null;
}

export function toggleCommentText(
  doc: Document,
  selection: Selection,
  behaviorOrLanguage: LanguageBehavior | string,
): { from: number; to: number; insert: string }[] {
  const behavior = typeof behaviorOrLanguage === "string" ? { comments: { line: commentPrefix(behaviorOrLanguage) ?? undefined } } : behaviorOrLanguage;
  const prefix = behavior.comments?.line;
  const ranges = selectedLines(doc, selection);
  if (prefix) {
    const commented = ranges.every((range) => doc.line(range.start).text.trim().startsWith(prefix));
    return ranges.map((range) => {
      const lines = [];
      for (let number = range.start; number <= range.end; number += 1) lines.push(doc.line(number).text);
      const insert = lines
        .map((line) => (commented ? uncomment(line, prefix) : line.trim() ? `${prefix} ${line}` : line))
        .join("\n");
      return { from: doc.line(range.start).from, to: doc.line(range.end).to, insert };
    });
  }
  const block = behavior.comments?.block;
  if (!block) return [];
  const edges = rangeEdges(selection.ranges[selection.primary] ?? { anchor: 0, head: 0 });
  const open = `${block[0]} `;
  const close = ` ${block[1]}`;
  const selected = doc.slice(edges.from, edges.to);
  const wrapped = selected.startsWith(open) && selected.endsWith(close);
  const insert = wrapped ? selected.slice(open.length, selected.length - close.length) : `${open}${selected}${close}`;
  return [{ from: edges.from, to: edges.to, insert }];
}

export function indentUnit(tabSize: number, useTabs: boolean): string {
  return useTabs ? "\t" : " ".repeat(Math.max(1, tabSize));
}

const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr",
]);

export function newlineText(line: string, tabSize: number, useTabs: boolean, behavior: LanguageBehavior = {}, column = line.length): string {
  const before = line.slice(0, Math.max(0, Math.min(column, line.length)));
  const base = /^[ \t]*/.exec(line)?.[0] ?? "";
  const extra = lineIncreases(before, behavior) ? indentUnit(tabSize, useTabs) : "";
  return `\n${base}${extra}`;
}

export function enterEdit(
  line: string,
  column: number,
  tabSize: number,
  useTabs: boolean,
  behavior: LanguageBehavior = {},
): { insert: string; cursor: number } {
  const at = Math.max(0, Math.min(column, line.length));
  const between = behavior.htmlTags ? betweenHtmlTags(line, at, tabSize, useTabs) : null;
  if (between) return between;
  const insert = newlineText(line, tabSize, useTabs, behavior, at);
  return { insert, cursor: insert.length };
}

export function htmlClosingTag(before: string): string | null {
  const match = /<([A-Za-z][\w:-]*)([^<>]*)$/.exec(before);
  if (!match) return null;
  const name = match[1] ?? "";
  const attrs = match[2] ?? "";
  if (/\/\s*$/.test(attrs) || VOID_TAGS.has(name.toLowerCase())) return null;
  return `</${name}>`;
}

export function reindentLine(
  text: string,
  lineFrom: number,
  lineText: string,
  column: number,
  tabSize: number,
  useTabs: boolean,
  behavior: LanguageBehavior = {},
  skip?: (index: number) => boolean,
): { text: string; column: number } | null {
  const indent = indentText(lineText);
  if (!indent) return null;
  const html = behavior.htmlTags ? /^\s*<\/([A-Za-z][\w:-]*)>\s*$/.exec(lineText) : null;
  let desired: string | null = null;
  if (html) {
    desired = htmlOpenIndent(text, lineFrom, (html[1] ?? "").toLowerCase());
  } else {
    const decrease = behavior.indent?.decrease;
    if (!decrease || !matches(decrease, lineText)) return null;
    const body = lineText.slice(indent.length);
    const bracketAt = body.search(/[}\])]/);
    if (bracketAt >= 0) {
      const closer = lineFrom + indent.length + bracketAt;
      const pair = matchBracket(text, closer, skip);
      if (pair) desired = indentText(text.slice(lineStart(text, pair.from), pair.from));
    }
  }
  if (desired == null) desired = shrinkIndent(indent, tabSize, useTabs);
  if (desired == null || desired === indent) return null;
  if (visualWidth(desired, tabSize) > visualWidth(indent, tabSize)) return null;
  const next = desired + lineText.slice(indent.length);
  const shift = indent.length - desired.length;
  return { text: next, column: Math.max(desired.length, column - shift) };
}

function lineIncreases(before: string, behavior: LanguageBehavior): boolean {
  if (behavior.htmlTags && trailingOpenTag(before)) return true;
  const increase = behavior.indent?.increase ?? /[[{(]\s*$|:\s*$/;
  return matches(increase, before.trimEnd());
}

function trailingOpenTag(before: string): boolean {
  const match = /<([A-Za-z][\w:-]*)([^<>]*)>\s*$/.exec(before);
  if (!match) return false;
  const name = match[1] ?? "";
  const attrs = match[2] ?? "";
  if (/\/\s*$/.test(attrs) || VOID_TAGS.has(name.toLowerCase())) return false;
  return true;
}

function betweenHtmlTags(line: string, column: number, tabSize: number, useTabs: boolean): { insert: string; cursor: number } | null {
  const before = line.slice(0, column);
  const after = line.slice(column);
  if (!trailingOpenTag(before) || !/^\s*<\/[A-Za-z][\w:-]*>/.test(after)) return null;
  const indent = indentText(line);
  const unit = indentUnit(tabSize, useTabs);
  const middle = `\n${indent}${unit}`;
  return { insert: `${middle}\n${indent}`, cursor: middle.length };
}

function htmlOpenIndent(text: string, closeFrom: number, name: string): string | null {
  const region = text.slice(0, closeFrom);
  const expression = /<!--[\s\S]*?-->|<\/?([A-Za-z][\w:-]*)[^>]*\/?>/g;
  const stack: { name: string; index: number }[] = [];
  let found: RegExpExecArray | null;
  while ((found = expression.exec(region))) {
    if (found[0].startsWith("<!--")) continue;
    const tag = (found[1] ?? "").toLowerCase();
    if (!tag) continue;
    if (found[0].startsWith("</")) {
      while (stack.length > 0 && stack[stack.length - 1]?.name !== tag) stack.pop();
      stack.pop();
      continue;
    }
    if (found[0].endsWith("/>") || VOID_TAGS.has(tag)) continue;
    stack.push({ name: tag, index: found.index });
  }
  const open = [...stack].reverse().find((item) => item.name === name);
  if (!open) return null;
  return indentText(text.slice(lineStart(text, open.index), open.index));
}

function indentText(line: string): string {
  return /^[ \t]*/.exec(line)?.[0] ?? "";
}

function lineStart(text: string, offset: number): number {
  return text.lastIndexOf("\n", Math.max(0, offset - 1)) + 1;
}

function matches(pattern: RegExp, value: string): boolean {
  pattern.lastIndex = 0;
  return pattern.test(value);
}

function shrinkIndent(indent: string, tabSize: number, useTabs: boolean): string | null {
  const unit = indentUnit(tabSize, useTabs);
  if (indent.endsWith(unit)) return indent.slice(0, -unit.length);
  if (indent.endsWith("\t")) return indent.slice(0, -1);
  const spaces = " ".repeat(Math.max(1, tabSize));
  if (indent.endsWith(spaces)) return indent.slice(0, -spaces.length);
  if (indent.endsWith(" ")) return indent.slice(0, -1);
  return null;
}

function visualWidth(indent: string, tabSize: number): number {
  let width = 0;
  for (const char of indent) width += char === "\t" ? tabSize - (width % tabSize) : 1;
  return width;
}

export function autoClose(
  text: string,
  from: number,
  to: number,
  typed: string,
  brackets: [string, string][] = DEFAULT_BRACKETS,
): { insert: string; head: number } | null {
  const table = Object.fromEntries(brackets);
  const closers = new Set(brackets.map((pair) => pair[1]));
  const closer = table[typed];
  if (!closer) {
    if (closers.has(typed) && from === to && text[from] === typed) return { insert: "", head: from + 1 };
    return null;
  }
  if (from !== to && (typed === "(" || typed === "[" || typed === "{")) {
    return { insert: `${typed}${text.slice(from, to)}${closer}`, head: to + 1 };
  }
  if (from !== to) return null;
  if ((typed === '"' || typed === "'") && /[\w$]/.test(text[from] ?? "")) return null;
  if ((typed === '"' || typed === "'") && text[from] === typed) return { insert: "", head: from + 1 };
  return { insert: typed + closer, head: from + 1 };
}

export function matchBracket(
  text: string,
  offset: number,
  skip?: (index: number) => boolean,
): { from: number; to: number } | null {
  const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  const openers = new Set(Object.keys(pairs));
  const closers = new Set(Object.values(pairs));
  const index = Math.min(Math.max(0, offset), Math.max(0, text.length - 1));
  const around = text[index] ?? "";
  const before = text[index - 1] ?? "";
  let at = -1;
  let direction: 1 | -1 = 1;
  let opener = "";
  if (openers.has(around)) {
    at = index;
    opener = around;
  } else if (closers.has(before)) {
    at = index - 1;
    direction = -1;
    opener = Object.keys(pairs).find((key) => pairs[key] === before) ?? "";
  } else if (closers.has(around)) {
    at = index;
    direction = -1;
    opener = Object.keys(pairs).find((key) => pairs[key] === around) ?? "";
  } else if (openers.has(before)) {
    at = index - 1;
    opener = before;
  }
  if (at < 0 || !opener || skip?.(at)) return null;
  const closer = pairs[opener] ?? "";
  let depth = 0;
  if (direction > 0) {
    for (let cursor = at; cursor < text.length; cursor += 1) {
      if (skip?.(cursor)) continue;
      const char = text[cursor];
      if (char === opener) depth += 1;
      else if (char === closer) {
        depth -= 1;
        if (depth === 0) return { from: at, to: cursor };
      }
    }
  } else {
    for (let cursor = at; cursor >= 0; cursor -= 1) {
      if (skip?.(cursor)) continue;
      const char = text[cursor];
      if (char === closer) depth += 1;
      else if (char === opener) {
        depth -= 1;
        if (depth === 0) return { from: cursor, to: at };
      }
    }
  }
  return null;
}

export function hasNestedLine(lines: string[], lineNumber: number): boolean {
  const indent = leading(lines[lineNumber - 1] ?? "");
  for (let number = lineNumber + 1; number <= lines.length; number += 1) {
    const next = lines[number - 1] ?? "";
    if (!next.trim()) continue;
    return leading(next) > indent;
  }
  return false;
}

export function foldableLines(lines: string[], lineNumber: number): { start: number; end: number } | null {
  const line = lines[lineNumber - 1] ?? "";
  const indent = leading(line);
  let end = lineNumber;
  for (let number = lineNumber + 1; number <= lines.length; number += 1) {
    const next = lines[number - 1] ?? "";
    if (!next.trim()) {
      end = number;
      continue;
    }
    if (leading(next) <= indent) break;
    end = number;
  }
  return end > lineNumber ? { start: lineNumber, end } : null;
}

export function selectedLines(doc: Document, selection: Selection): { start: number; end: number }[] {
  const blocks = selection.ranges.map((range) => lineBlock(doc, range));
  blocks.sort((left, right) => left.start - right.start);
  const merged: { start: number; end: number }[] = [];
  for (const block of blocks) {
    const last = merged[merged.length - 1];
    if (last && block.start <= last.end + 1) last.end = Math.max(last.end, block.end);
    else merged.push({ ...block });
  }
  return merged;
}

function lineBlock(doc: Document, range: Range): { start: number; end: number } {
  const edges = rangeEdges(range);
  const start = doc.lineAt(edges.from);
  let endOffset = edges.to;
  if (endOffset > edges.from && doc.lineAt(endOffset).from === endOffset) endOffset -= 1;
  const end = doc.lineAt(Math.max(start.from, endOffset));
  return { start: start.number, end: end.number };
}

export function reindentPaste(text: string, destinationIndent: string): string {
  const rows = text.replace(/\r\n/g, "\n").split("\n");
  if (rows.length < 2) return text;
  const base = Math.min(...rows.filter((row) => row.trim()).map((row) => leading(row)));
  return rows.map((row) => (row.trim() ? destinationIndent + row.slice(Math.min(base, row.length)) : row)).join("\n");
}

export function commonEdit(before: string, after: string): { from: number; to: number; insert: string } {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  return { from: start, to: endBefore, insert: after.slice(start, endAfter) };
}

export type FoldRange = { start: number; end: number };

export function shiftFolds(folds: FoldRange[], line: number, removedLines: number, insertedLines: number): FoldRange[] {
  const delta = insertedLines - removedLines;
  const touchEnd = line + Math.max(removedLines, 1) - 1;
  return folds.flatMap((fold) => {
    const touches = line <= fold.end && touchEnd >= fold.start;
    if (touches) return [];
    if (line < fold.start) return [{ start: fold.start + delta, end: fold.end + delta }];
    return [fold];
  });
}

export function markerFold(lines: string[], lineNumber: number, start: RegExp, end: RegExp): FoldRange | null {
  start.lastIndex = 0;
  if (!start.test(lines[lineNumber - 1] ?? "")) return null;
  for (let number = lineNumber + 1; number <= lines.length; number += 1) {
    end.lastIndex = 0;
    if (end.test(lines[number - 1] ?? "")) return { start: lineNumber, end: number - 1 };
  }
  return null;
}

function uncomment(line: string, prefix: string): string {
  const match = new RegExp(`^(\\s*)${escapeRegExp(prefix)} ?`).exec(line);
  if (!match) return line;
  return `${match[1] ?? ""}${line.slice(match[0].length)}`;
}

function leading(line: string): number {
  return /^[ \t]*/.exec(line)?.[0].length ?? 0;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
