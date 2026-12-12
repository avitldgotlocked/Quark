import type { Document } from "./document";
import { charClass, clamp, columnOf, offsetAtColumn, stepBackward, stepForward, type CharClass } from "./text";

export type Range = { anchor: number; head: number };
export type Selection = { ranges: Range[]; primary: number };

export function rangeEdges(range: Range): { from: number; to: number } {
  return { from: Math.min(range.anchor, range.head), to: Math.max(range.anchor, range.head) };
}

export function selectionOf(anchor: number, head = anchor): Selection {
  return { ranges: [{ anchor, head }], primary: 0 };
}

export function primaryRange(selection: Selection): Range {
  return selection.ranges[selection.primary] ?? selection.ranges[0] ?? { anchor: 0, head: 0 };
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
    if (last && edges.from <= rangeEdges(last).to) {
      const lastEdges = rangeEdges(last);
      const from = lastEdges.from;
      const to = Math.max(lastEdges.to, edges.to);
      const head = item.index === primary || merged.length - 1 === primaryIndex ? item.range.head : last.head;
      merged[merged.length - 1] = { anchor: head === to ? from : to, head };
      if (item.index === primary) primaryIndex = merged.length - 1;
    } else {
      if (item.index === primary) primaryIndex = merged.length;
      merged.push(item.range);
    }
  }
  return { ranges: merged.length > 0 ? merged : [{ anchor: 0, head: 0 }], primary: primaryIndex };
}

export function addRange(selection: Selection, range: Range): Selection {
  return normalizeSelection([...selection.ranges, range], selection.ranges.length);
}

function mapHeads(doc: Document, selection: Selection, extend: boolean, nextHead: (head: number) => number): Selection {
  const text = doc.toString();
  const ranges = selection.ranges.map((range) => {
    const head = clamp(nextHead(range.head), 0, text.length);
    return { anchor: extend ? range.anchor : head, head };
  });
  return normalizeSelection(ranges, selection.primary);
}

export function moveByCharacter(doc: Document, selection: Selection, direction: -1 | 1, extend: boolean): Selection {
  const text = doc.toString();
  return mapHeads(doc, selection, extend, (head) => (direction < 0 ? stepBackward(text, head) : stepForward(text, head)));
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

export function moveByWord(doc: Document, selection: Selection, direction: -1 | 1, extend: boolean): Selection {
  const text = doc.toString();
  return mapHeads(doc, selection, extend, (head) => wordDestination(text, head, direction));
}

export function moveToLineEdge(doc: Document, selection: Selection, edge: "start" | "end", extend: boolean): Selection {
  return mapHeads(doc, selection, extend, (head) => {
    const line = doc.lineAt(head);
    return edge === "start" ? line.from : line.to;
  });
}

export function moveToDocumentEdge(doc: Document, selection: Selection, edge: "start" | "end", extend: boolean): Selection {
  return mapHeads(doc, selection, extend, () => (edge === "start" ? 0 : doc.length));
}

export function moveVertical(
  doc: Document,
  selection: Selection,
  direction: -1 | 1,
  extend: boolean,
  goal: number | null,
  tabSize: number,
): { selection: Selection; goal: number } {
  const current = primaryRange(selection);
  const line = doc.lineAt(current.head);
  const nextGoal = goal ?? columnOf(line.text, current.head - line.from, tabSize);
  const targetNumber = clamp(line.number + direction, 1, doc.lineCount);
  const target = doc.line(targetNumber);
  const head = target.from + offsetAtColumn(target.text, nextGoal, tabSize);
  const ranges = selection.ranges.map((range, index) => {
    if (index !== selection.primary) return extend ? range : { anchor: range.head, head: range.head };
    return { anchor: extend ? range.anchor : head, head };
  });
  return { selection: normalizeSelection(ranges, selection.primary), goal: nextGoal };
}

export function selectAll(doc: Document): Selection {
  return selectionOf(0, doc.length);
}

export function selectWord(doc: Document, offset: number): Selection {
  const text = doc.toString();
  const at = clamp(offset, 0, text.length);
  if (at < text.length && charClass(text, at) === "word") {
    return selectionOf(skipClass(text, at, -1, "word"), skipClass(text, at, 1, "word"));
  }
  if (at > 0 && charClass(text, stepBackward(text, at)) === "word") {
    const head = at;
    return selectionOf(skipClass(text, head, -1, "word"), head);
  }
  const next = stepForward(text, at);
  return selectionOf(at, next);
}

export function selectLine(doc: Document, offset: number): Selection {
  const line = doc.lineAt(offset);
  const end = line.number < doc.lineCount ? doc.line(line.number + 1).from : doc.length;
  return selectionOf(line.from, end);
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
  return normalizeSelection(ranges, ranges.length - 1);
}

export function selectionText(doc: Document, selection: Selection): string {
  return selection.ranges.map((range) => doc.slice(rangeEdges(range).from, rangeEdges(range).to)).join("\n");
}
