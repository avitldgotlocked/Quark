import { describe, expect, it } from "vitest";
import { Document } from "./document";
import {
  addCursorVertical,
  expandSelection,
  extendByUnit,
  mapSelection,
  moveByCharacter,
  moveByWord,
  moveVertical,
  normalizeSelection,
  selectionOf,
  smartHome,
  wordRangeAt,
  type Selection,
} from "./selection";

const carets = (...heads: number[]): Selection => ({ ranges: heads.map((head) => ({ anchor: head, head })), primary: 0 });
const heads = (selection: Selection) => selection.ranges.map((range) => range.head);

describe("selection motion", () => {
  const doc = new Document("hello world\n  indented\n\nlast😀x");

  it("collapses a selection to its edge on plain arrows", () => {
    expect(moveByCharacter(doc, selectionOf(2, 8), -1, false)).toEqual(selectionOf(2));
    expect(moveByCharacter(doc, selectionOf(8, 2), 1, false)).toEqual(selectionOf(8));
    expect(moveByCharacter(doc, selectionOf(2, 8), 1, true)).toEqual(selectionOf(2, 9));
  });

  it("steps over surrogate pairs and line breaks", () => {
    const emoji = doc.toString().indexOf("😀");
    expect(heads(moveByCharacter(doc, carets(emoji), 1, false))).toEqual([emoji + 2]);
    expect(heads(moveByCharacter(doc, carets(emoji + 2), -1, false))).toEqual([emoji]);
    expect(heads(moveByCharacter(doc, carets(11), 1, false))).toEqual([12]);
  });

  it("moves by word without crossing more than one line break", () => {
    expect(heads(moveByWord(doc, carets(0), 1, false))).toEqual([5]);
    expect(heads(moveByWord(doc, carets(5), 1, false))).toEqual([11]);
    expect(heads(moveByWord(doc, carets(11), 1, false))).toEqual([12]);
    expect(heads(moveByWord(doc, carets(12), -1, false))).toEqual([11]);
  });

  it("moves every caret vertically and keeps goal columns", () => {
    const text = new Document("abcdef\nab\nabcdef\nabcdef");
    const first = moveVertical(text, carets(5, 21), 1, false, null, 4);
    expect(heads(first.selection)).toEqual([9, 23]);
    const second = moveVertical(text, first.selection, 1, false, first.goals, 4);
    expect(heads(second.selection)).toEqual([15, 23]);
  });

  it("skips folded lines when moving vertically", () => {
    const text = new Document("a\nb\nc\nd");
    const moved = moveVertical(text, carets(0), 1, false, null, 4, (line) => line === 2 || line === 3);
    expect(heads(moved.selection)).toEqual([6]);
  });

  it("toggles smart home between indentation and column zero", () => {
    const start = 12;
    const first = smartHome(doc, carets(start + 6), false);
    expect(heads(first)).toEqual([start + 2]);
    expect(heads(smartHome(doc, first, false))).toEqual([start]);
  });

  it("adds a cursor above or below", () => {
    const text = new Document("abc\nabc\nabc");
    const added = addCursorVertical(text, carets(5), 1, 4);
    expect(heads(added)).toEqual([5, 9]);
    expect(added.primary).toBe(1);
  });

  it("merges overlapping ranges and keeps the primary", () => {
    const merged = normalizeSelection([{ anchor: 0, head: 4 }, { anchor: 3, head: 6 }, { anchor: 6, head: 6 }], 1);
    expect(merged.ranges).toEqual([{ anchor: 0, head: 6 }]);
    expect(merged.primary).toBe(0);
    const apart = normalizeSelection([{ anchor: 0, head: 2 }, { anchor: 2, head: 4 }], 0);
    expect(apart.ranges.length).toBe(2);
  });

  it("extends by word and line units", () => {
    const origin = wordRangeAt(doc, 1);
    expect(extendByUnit(doc, origin, 8, "word")).toEqual({ anchor: 0, head: 11 });
    expect(extendByUnit(doc, { from: 12, to: 23 }, 2, "line")).toEqual({ anchor: 23, head: 0 });
  });

  it("expands selection from word to brackets to line", () => {
    const text = new Document("call(foo, bar)");
    const word = expandSelection(text, selectionOf(6));
    expect(word.ranges[0]).toEqual({ anchor: 5, head: 8 });
    const inner = expandSelection(text, word);
    expect(inner.ranges[0]).toEqual({ anchor: 5, head: 13 });
    const outer = expandSelection(text, inner);
    expect(outer.ranges[0]).toEqual({ anchor: 4, head: 14 });
    const line = expandSelection(text, outer);
    expect(line.ranges[0]).toEqual({ anchor: 0, head: 14 });
  });

  it("maps selections through changes", () => {
    const mapped = mapSelection(carets(2, 8), [{ from: 0, to: 0, insert: "xx" }, { from: 4, to: 6, insert: "" }]);
    expect(heads(mapped)).toEqual([4, 8]);
  });
});
