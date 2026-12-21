import type { Document } from "./document";
import { charClass, clamp, columnOf, offsetAtColumn, stepBackward, stepForward, type CharClass } from "./text";

export type Range = { anchor: number; head: number };
export type Selection = { ranges: Range[]; primary: number };
export type SelectionUnit = "char" | "word" | "line";

export function rangeEdges(range: Range): { from: number; to: number } {
  return { from: Math.min(range.anchor, range.head), to: Math.max(range.anchor, range.head) };
}

export function selectionOf(anchor: number, head = anchor): Selection {
  return { ranges: [{ anchor, head }], primary: 0 };
}

export function primaryRange(selection: Selection): Range {
  return selection.ranges[selection.primary] ?? selection.ranges[0] ?? { anchor: 0, head: 0 };
}

export function sameSelection(left: Selection, right: Selection): boolean {
  return (
    left.primary === right.primary &&
    left.ranges.length === right.ranges.length &&
    left.ranges.every((range, index) => range.anchor === right.ranges[index]?.anchor && range.head === right.ranges[index]?.head)
  );
}

export function clampSelection(doc: Document, selection: Selection): Selection {
  const ranges = selection.ranges.map((range) => ({
    anchor: clamp(range.anchor, 0, doc.length),
    head: clamp(range.head, 0, doc.length),
  }));
  if (ranges.length === 0) return selectionOf(0);
  return normalizeSelection(ranges, clamp(selection.primary, 0, ranges.length - 1));
}

export function normalizeSelection(ranges: Range[], primary: number): Selection {
  const ordered = ranges
    .map((range, index) => ({ range, index }))
    .sort((left, right) => rangeEdges(left.range).from - rangeEdges(right.range).from || left.index - right.index);
  const merged: Range[] = [];
  let primaryIndex = 0;
  for (const item of ordered) {
    const last = merged[merged.length - 1];
    const edges = rangeEdges(item.range);
    const lastEdges = last ? rangeEdges(last) : null;
    const touches =
      lastEdges !== null &&
      (edges.from < lastEdges.to || (edges.from === lastEdges.to && (edges.from === edges.to || lastEdges.from === lastEdges.to)));
    if (last && lastEdges && touches) {
      const from = lastEdges.from;
      const to = Math.max(lastEdges.to, edges.to);
      const keep = item.index === primary ? item.range : last;
      const forward = keep.head >= keep.anchor;
      merged[merged.length - 1] = forward ? { anchor: from, head: to } : { anchor: to, head: from };
      if (item.index === primary) primaryIndex = merged.length - 1;
    } else {
      if (item.index === primary) primaryIndex = merged.length;
      merged.push({ anchor: item.range.anchor, head: item.range.head });
    }
  }
  return { ranges: merged.length > 0 ? merged : [{ anchor: 0, head: 0 }], primary: primaryIndex };
}

export function addRange(selection: Selection, range: Range): Selection {
  return normalizeSelection([...selection.ranges, range], selection.ranges.length);
}

export function collapseToPrimary(selection: Selection): Selection {
  const range = primaryRange(selection);
  return { ranges: [{ anchor: range.anchor, head: range.head }], primary: 0 };
}

function mapRanges(selection: Selection, next: (range: Range) => Range): Selection {
  return normalizeSelection(selection.ranges.map(next), selection.primary);
}

function charStep(doc: Document, offset: number, direction: -1 | 1): number {
  const line = doc.lineAt(offset);
  const local = offset - line.from;
  if (direction < 0) {
    if (local === 0) return Math.max(0, offset - 1);
    return line.from + stepBackward(line.text, local);
  }
  if (local >= line.text.length) return Math.min(doc.length, offset + 1);
  return line.from + stepForward(line.text, local);
}

export function moveByCharacter(doc: Document, selection: Selection, direction: -1 | 1, extend: boolean): Selection {
  return mapRanges(selection, (range) => {
    if (!extend && range.anchor !== range.head) {
      const edges = rangeEdges(range);
      const at = direction < 0 ? edges.from : edges.to;
      return { anchor: at, head: at };
    }
    const head = charStep(doc, range.head, direction);
    return { anchor: extend ? range.anchor : head, head };
  });
}

function skipClass(text: string, index: number, direction: -1 | 1, kind: CharClass): number {
  let cursor = index;
  if (direction > 0) {
    while (cursor < text.length && charClass(text, cursor) === kind) cursor = stepForward(text, cursor);
    return cursor;
  }
  while (cursor > 0 && charClass(text, stepBackward(text, cursor)) === kind) cursor = stepBackward(text, cursor);
  return cursor;
}

export function wordDestination(text: string, index: number, direction: -1 | 1): number {
  if (direction > 0) {
    if (index >= text.length) return text.length;
    const kind = charClass(text, index);
    if (kind === "space") {
      const after = skipClass(text, index, 1, "space");
      if (after >= text.length) return after;
      return skipClass(text, after, 1, charClass(text, after));
    }
    return skipClass(text, index, 1, kind);
  }
  if (index <= 0) return 0;
  const before = stepBackward(text, index);
  const kind = charClass(text, before);
  if (kind === "space") {
    const after = skipClass(text, index, -1, "space");
    if (after <= 0) return 0;
    return skipClass(text, after, -1, charClass(text, stepBackward(text, after)));
  }
  return skipClass(text, index, -1, kind);
}

export function wordStep(doc: Document, offset: number, direction: -1 | 1): number {
  const line = doc.lineAt(offset);
  const local = offset - line.from;
  if (direction > 0 && local >= line.text.length) return Math.min(doc.length, offset + 1);
  if (direction < 0 && local === 0) return Math.max(0, offset - 1);
  return line.from + wordDestination(line.text, local, direction);
}

export function moveByWord(doc: Document, selection: Selection, direction: -1 | 1, extend: boolean): Selection {
  return mapRanges(selection, (range) => {
    const head = wordStep(doc, range.head, direction);
    return { anchor: extend ? range.anchor : head, head };
  });
}

export function moveToLineEdge(doc: Document, selection: Selection, edge: "start" | "end", extend: boolean): Selection {
  return mapRanges(selection, (range) => {
    const line = doc.lineAt(range.head);
    const head = edge === "start" ? line.from : line.to;
    return { anchor: extend ? range.anchor : head, head };
  });
}

export function smartHome(doc: Document, selection: Selection, extend: boolean): Selection {
  return mapRanges(selection, (range) => {
    const line = doc.lineAt(range.head);
    const indent = /^[ \t]*/.exec(line.text)?.[0].length ?? 0;
    const local = range.head - line.from;
    const head = line.from + (local === indent || indent === line.text.length ? 0 : indent);
    return { anchor: extend ? range.anchor : head, head };
  });
}

export function moveToDocumentEdge(doc: Document, selection: Selection, edge: "start" | "end", extend: boolean): Selection {
  const head = edge === "start" ? 0 : doc.length;
  if (!extend) return selectionOf(head);
  const primary = primaryRange(selection);
  return selectionOf(primary.anchor, head);
}

export function verticalTarget(
  doc: Document,
  line: number,
  direction: -1 | 1,
  count: number,
  isHidden: (line: number) => boolean,
): number | null {
  let target = line;
  let moved = 0;
  while (moved < count) {
    let next = target + direction;
    while (next >= 1 && next <= doc.lineCount && isHidden(next)) next += direction;
    if (next < 1 || next > doc.lineCount) break;
    target = next;
    moved += 1;
  }
  return moved === 0 ? null : target;
}

export function moveVertical(
  doc: Document,
  selection: Selection,
  direction: -1 | 1,
  extend: boolean,
  goals: readonly number[] | null,
  tabSize: number,
  isHidden: (line: number) => boolean = () => false,
  count = 1,
): { selection: Selection; goals: number[] } {
  const nextGoals: number[] = [];
  const ranges = selection.ranges.map((range, index) => {
    const line = doc.lineAt(range.head);
    const goal = goals?.[index] ?? columnOf(line.text, range.head - line.from, tabSize);
    nextGoals.push(goal);
    const target = verticalTarget(doc, line.number, direction, count, isHidden);
    let head: number;
    if (target === null) head = direction < 0 ? 0 : doc.length;
    else {
      const info = doc.line(target);
      head = info.from + offsetAtColumn(info.text, goal, tabSize);
    }
    return { anchor: extend ? range.anchor : head, head };
  });
  const next = normalizeSelection(ranges, selection.primary);
  return { selection: next, goals: next.ranges.length === ranges.length ? nextGoals : [] };
}

export function addCursorVertical(
  doc: Document,
  selection: Selection,
  direction: -1 | 1,
  tabSize: number,
  isHidden: (line: number) => boolean = () => false,
): Selection {
  const heads = selection.ranges.map((range) => range.head);
  const edge = direction < 0 ? Math.min(...heads) : Math.max(...heads);
  const primary = primaryRange(selection);
  const primaryLine = doc.lineAt(primary.head);
  const column = columnOf(primaryLine.text, primary.head - primaryLine.from, tabSize);
  const line = doc.lineAt(edge);
  const target = verticalTarget(doc, line.number, direction, 1, isHidden);
  if (target === null) return selection;
  const info = doc.line(target);
  const offset = info.from + offsetAtColumn(info.text, column, tabSize);
  return addRange(selection, { anchor: offset, head: offset });
}

export function selectAll(doc: Document): Selection {
  return selectionOf(0, doc.length);
}

export function wordRangeAt(doc: Document, offset: number): { from: number; to: number } {
  const line = doc.lineAt(offset);
  const text = line.text;
  const at = clamp(offset - line.from, 0, text.length);
  if (at < text.length && charClass(text, at) === "word") {
    return { from: line.from + skipClass(text, at, -1, "word"), to: line.from + skipClass(text, at, 1, "word") };
  }
  if (at > 0 && charClass(text, stepBackward(text, at)) === "word") {
    return { from: line.from + skipClass(text, at, -1, "word"), to: line.from + at };
  }
  if (at < text.length && charClass(text, at) === "space") {
    return { from: line.from + skipClass(text, at, -1, "space"), to: line.from + skipClass(text, at, 1, "space") };
  }
  if (at >= text.length) return { from: line.from + at, to: line.from + at };
  return { from: line.from + at, to: line.from + stepForward(text, at) };
}

export function selectWord(doc: Document, offset: number): Selection {
  const range = wordRangeAt(doc, offset);
  return selectionOf(range.from, range.to);
}

export function lineRangeAt(doc: Document, offset: number): { from: number; to: number } {
  const line = doc.lineAt(offset);
  const end = line.number < doc.lineCount ? doc.line(line.number + 1).from : doc.length;
  return { from: line.from, to: end };
}

export function selectLine(doc: Document, offset: number): Selection {
  const range = lineRangeAt(doc, offset);
  return selectionOf(range.from, range.to);
}

export function unitRangeAt(doc: Document, offset: number, unit: SelectionUnit): { from: number; to: number } {
  if (unit === "word") return wordRangeAt(doc, offset);
  if (unit === "line") return lineRangeAt(doc, offset);
  return { from: offset, to: offset };
}

export function extendByUnit(doc: Document, origin: { from: number; to: number }, offset: number, unit: SelectionUnit): Range {
  const target = unitRangeAt(doc, offset, unit);
  if (target.from < origin.from) return { anchor: origin.to, head: target.from };
  return { anchor: origin.from, head: Math.max(origin.to, target.to) };
}

export function expandSelection(doc: Document, selection: Selection, skip?: (index: number) => boolean): Selection {
  const text = doc.toString();
  return normalizeSelection(
    selection.ranges.map((range) => {
      const edges = rangeEdges(range);
      const next = expandRange(doc, text, edges, skip);
      return next ? { anchor: next.from, head: next.to } : range;
    }),
    selection.primary,
  );
}

function expandRange(
  doc: Document,
  text: string,
  edges: { from: number; to: number },
  skip?: (index: number) => boolean,
): { from: number; to: number } | null {
  const candidates: { from: number; to: number }[] = [];
  const word = wordRangeAt(doc, edges.from);
  if (word.from <= edges.from && word.to >= edges.to && /\w/.test(text.slice(word.from, word.to))) candidates.push(word);
  const pair = enclosingBrackets(text, edges.from, edges.to, skip);
  if (pair) {
    candidates.push({ from: pair.from + 1, to: pair.to });
    candidates.push({ from: pair.from, to: pair.to + 1 });
  }
  const startLine = doc.lineAt(edges.from);
  const endLine = doc.lineAt(edges.to);
  const indent = /^[ \t]*/.exec(startLine.text)?.[0].length ?? 0;
  candidates.push({ from: startLine.from + Math.min(indent, edges.from - startLine.from), to: endLine.to });
  candidates.push({ from: startLine.from, to: endLine.to });
  candidates.push({ from: 0, to: doc.length });
  let best: { from: number; to: number } | null = null;
  for (const candidate of candidates) {
    const contains = candidate.from <= edges.from && candidate.to >= edges.to;
    const larger = candidate.to - candidate.from > edges.to - edges.from;
    if (!contains || !larger) continue;
    if (!best || candidate.to - candidate.from < best.to - best.from) best = candidate;
  }
  return best;
}

const OPENERS: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
const CLOSERS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

export function enclosingBrackets(
  text: string,
  from: number,
  to: number,
  skip?: (index: number) => boolean,
  limit = 200_000,
): { from: number; to: number } | null {
  const stack: string[] = [];
  const floor = Math.max(0, from - limit);
  for (let cursor = from - 1; cursor >= floor; cursor -= 1) {
    if (skip?.(cursor)) continue;
    const char = text[cursor] ?? "";
    if (CLOSERS[char]) stack.push(char);
    else if (OPENERS[char]) {
      if (stack.length > 0) {
        if (stack[stack.length - 1] === OPENERS[char]) stack.pop();
        continue;
      }
      const close = matchingClose(text, cursor, skip, limit);
      if (close !== null && close >= to) return { from: cursor, to: close };
    }
  }
  return null;
}

function matchingClose(text: string, open: number, skip: ((index: number) => boolean) | undefined, limit: number): number | null {
  const opener = text[open] ?? "";
  const closer = OPENERS[opener];
  if (!closer) return null;
  let depth = 0;
  const ceiling = Math.min(text.length, open + limit);
  for (let cursor = open; cursor < ceiling; cursor += 1) {
    if (skip?.(cursor)) continue;
    const char = text[cursor];
    if (char === opener) depth += 1;
    else if (char === closer) {
      depth -= 1;
      if (depth === 0) return cursor;
    }
  }
  return null;
}

export function rectangularSelection(
  doc: Document,
  anchorLine: number,
  anchorColumn: number,
  headLine: number,
  headColumn: number,
  tabSize: number,
): Selection {
  const top = Math.min(anchorLine, headLine);
  const bottom = Math.max(anchorLine, headLine);
  const ranges: Range[] = [];
  for (let number = top; number <= bottom; number += 1) {
    const line = doc.line(number);
    const anchor = line.from + offsetAtColumn(line.text, anchorColumn, tabSize);
    const head = line.from + offsetAtColumn(line.text, headColumn, tabSize);
    ranges.push({ anchor, head });
  }
  const primary = headLine >= anchorLine ? ranges.length - 1 : 0;
  return normalizeSelection(ranges, primary);
}

export function selectionText(doc: Document, selection: Selection): string {
  return selectionPieces(doc, selection).join("\n");
}

export function selectionPieces(doc: Document, selection: Selection): string[] {
  return [...selection.ranges]
    .sort((left, right) => rangeEdges(left).from - rangeEdges(right).from)
    .map((range) => doc.slice(rangeEdges(range).from, rangeEdges(range).to));
}

export function mapOffset(offset: number, changes: readonly { from: number; to: number; insert: string }[], assoc: -1 | 1 = 1): number {
  let shift = 0;
  for (const change of changes) {
    if (change.from > offset) break;
    const delta = change.insert.length - (change.to - change.from);
    if (change.to < offset) {
      shift += delta;
      continue;
    }
    if (change.from === offset && change.to === offset) {
      if (assoc > 0) shift += delta;
      continue;
    }
    if (change.to === offset && change.from < offset) {
      shift += delta;
      continue;
    }
    return change.from + shift + (assoc > 0 ? change.insert.length : 0);
  }
  return offset + shift;
}

export function mapSelection(selection: Selection, changes: { from: number; to: number; insert: string }[]): Selection {
  const sorted = [...changes].sort((left, right) => left.from - right.from);
  return normalizeSelection(
    selection.ranges.map((range) => ({ anchor: mapOffset(range.anchor, sorted), head: mapOffset(range.head, sorted) })),
    selection.primary,
  );
}
