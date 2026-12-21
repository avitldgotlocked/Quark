import { describe, expect, it } from "vitest";
import { applyChanges, copyLines, deleteLines, indentDeleteStart, insertLine, joinLines } from "./commands";
import { Document } from "./document";
import { selectionOf, type Selection } from "./selection";

const run = (text: string, selection: Selection, command: (doc: Document, selection: Selection) => { changes: { from: number; to: number; insert: string }[]; selection: Selection }) => {
  const doc = new Document(text);
  const result = command(doc, selection);
  applyChanges(doc, result.changes);
  return { text: doc.toString(), heads: result.selection.ranges.map((range) => range.head) };
};

describe("line commands", () => {
  it("deletes lines", () => {
    expect(run("a\nb\nc", selectionOf(2), deleteLines)).toEqual({ text: "a\nc", heads: [2] });
    expect(run("a\nb\nc", selectionOf(4), deleteLines)).toEqual({ text: "a\nb", heads: [2] });
    expect(run("only", selectionOf(1), deleteLines)).toEqual({ text: "", heads: [0] });
  });

  it("copies lines down and up", () => {
    expect(run("ab\ncd", selectionOf(1), (doc, sel) => copyLines(doc, sel, 1))).toEqual({ text: "ab\nab\ncd", heads: [4] });
    expect(run("ab\ncd", selectionOf(4), (doc, sel) => copyLines(doc, sel, -1))).toEqual({ text: "ab\ncd\ncd", heads: [4] });
  });

  it("inserts lines with the same indent", () => {
    expect(run("  ab\ncd", selectionOf(3), (doc, sel) => insertLine(doc, sel, 1))).toEqual({ text: "  ab\n  \ncd", heads: [7] });
    expect(run("  ab\ncd", selectionOf(3), (doc, sel) => insertLine(doc, sel, -1))).toEqual({ text: "  \n  ab\ncd", heads: [2] });
  });

  it("joins lines", () => {
    expect(run("foo  \n   bar\nbaz", selectionOf(1), joinLines)).toEqual({ text: "foo bar\nbaz", heads: [4] });
    expect(run("f(\n  x\n)", selectionOf(0, 7), joinLines).text).toBe("f(x)");
  });

  it("deletes indentation back to the previous stop", () => {
    expect(indentDeleteStart("      x", 6, 4)).toBe(4);
    expect(indentDeleteStart("    x", 4, 4)).toBe(0);
    expect(indentDeleteStart("\t\tx", 2, 4)).toBe(1);
    expect(indentDeleteStart("  a x", 4, 4)).toBeNull();
  });
});
