import type { Document } from "./document";
import { selectedLines } from "./edit";
import { normalizeSelection, rangeEdges, type Range, type Selection } from "./selection";
import { columnOf } from "./text";

export type Change = { from: number; to: number; insert: string };
export type CommandResult = { changes: Change[]; selection: Selection };

export function applyChanges(doc: Document, changes: readonly Change[]) {
  const ordered = [...changes].sort((left, right) => right.from - left.from);
  for (const change of ordered) doc.replace(change.from, change.to, change.insert);
}

function shifted(changes: readonly Change[], offset: number): number {
  let shift = 0;
  for (const change of changes) {
    if (change.to <= offset) shift += change.insert.length - (change.to - change.from);
  }
  return offset + shift;
}

export function deleteLines(doc: Document, selection: Selection): CommandResult {
  const blocks = selectedLines(doc, selection);
  const changes: Change[] = [];
  const targets: number[] = [];
  for (const block of blocks) {
    const first = doc.line(block.start);
    const last = doc.line(block.end);
    if (block.end < doc.lineCount) {
      changes.push({ from: first.from, to: doc.line(block.end + 1).from, insert: "" });
      targets.push(first.from);
    } else if (block.start > 1) {
      const previous = doc.line(block.start - 1);
      changes.push({ from: previous.to, to: last.to, insert: "" });
      targets.push(previous.from);
    } else {
      changes.push({ from: first.from, to: last.to, insert: "" });
      targets.push(first.from);
    }
  }
  const heads = targets.map((target) => shifted(changes, target));
  return { changes, selection: normalizeSelection(heads.map((head) => ({ anchor: head, head })), 0) };
}

export function copyLines(doc: Document, selection: Selection, direction: -1 | 1): CommandResult {
  const blocks = selectedLines(doc, selection);
  const changes: Change[] = [];
  for (const block of blocks) {
    const first = doc.line(block.start);
    const last = doc.line(block.end);
    const text = doc.slice(first.from, last.to);
    if (direction > 0) changes.push({ from: last.to, to: last.to, insert: `\n${text}` });
    else changes.push({ from: first.from, to: first.from, insert: `${text}\n` });
  }
  const mapOffset = (offset: number) => {
    const line = doc.lineAt(offset).number;
    let shift = 0;
    blocks.forEach((block, index) => {
      const size = changes[index]?.insert.length ?? 0;
      if (block.end < line) shift += size;
      else if (direction > 0 && line >= block.start && line <= block.end) shift += size;
    });
    return offset + shift;
  };
  const ranges = selection.ranges.map((range) => ({ anchor: mapOffset(range.anchor), head: mapOffset(range.head) }));
  return { changes, selection: normalizeSelection(ranges, selection.primary) };
}

export function insertLine(doc: Document, selection: Selection, direction: -1 | 1): CommandResult {
  const lines = [...new Set(selection.ranges.map((range) => doc.lineAt(range.head).number))].sort((left, right) => left - right);
  const changes: Change[] = [];
  const heads: number[] = [];
  for (const number of lines) {
    const line = doc.line(number);
    const indent = /^[ \t]*/.exec(line.text)?.[0] ?? "";
    if (direction > 0) changes.push({ from: line.to, to: line.to, insert: `\n${indent}` });
    else changes.push({ from: line.from, to: line.from, insert: `${indent}\n` });
  }
  let shift = 0;
  for (const change of changes) {
    const head = direction > 0 ? change.from + shift + change.insert.length : change.from + shift + change.insert.length - 1;
    heads.push(head);
    shift += change.insert.length;
  }
  return { changes, selection: normalizeSelection(heads.map((head) => ({ anchor: head, head })), 0) };
}

export function joinLines(doc: Document, selection: Selection): CommandResult {
  const changes: Change[] = [];
  const seen = new Set<number>();
  for (const range of selection.ranges) {
    const edges = rangeEdges(range);
    const startLine = doc.lineAt(edges.from).number;
    let endLine = doc.lineAt(edges.to).number;
    if (endLine === startLine) endLine = Math.min(doc.lineCount, startLine + 1);
    for (let number = startLine; number < endLine; number += 1) {
      if (seen.has(number)) continue;
      seen.add(number);
      const line = doc.line(number);
      const next = doc.line(number + 1);
      const trimmedEnd = line.text.replace(/[ \t]+$/, "").length;
      const leading = /^[ \t]*/.exec(next.text)?.[0].length ?? 0;
      const rest = next.text.slice(leading);
      const glue = trimmedEnd === 0 || rest.length === 0 || /^[)\]}]/.test(rest) || /[([{]$/.test(line.text.slice(0, trimmedEnd)) ? "" : " ";
      changes.push({ from: line.from + trimmedEnd, to: next.from + leading, insert: glue });
    }
  }
  changes.sort((left, right) => left.from - right.from);
  const heads = changes.map((change) => shifted(changes, change.from) + change.insert.length);
  if (heads.length === 0) return { changes, selection };
  return { changes, selection: normalizeSelection(heads.map((head) => ({ anchor: head, head })), 0) };
}

export function indentDeleteStart(lineText: string, local: number, tabSize: number): number | null {
  if (local <= 0) return null;
  const before = lineText.slice(0, local);
  if (!/^[ \t]+$/.test(before)) return null;
  if (before.endsWith("\t")) return local - 1;
  const column = columnOf(lineText, local, tabSize);
  const target = Math.max(0, (Math.ceil(column / tabSize) - 1) * tabSize);
  let cursor = local;
  while (cursor > 0 && lineText[cursor - 1] === " " && columnOf(lineText, cursor - 1, tabSize) >= target) cursor -= 1;
  return cursor === local ? local - 1 : cursor;
}
