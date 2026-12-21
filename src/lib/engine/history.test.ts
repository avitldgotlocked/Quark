import { describe, expect, it } from "vitest";
import { Document } from "./document";
import { History } from "./history";
import { selectionOf, type Selection } from "./selection";

describe("History", () => {
  it("restores multi-cursor selections on undo and redo", () => {
    const doc = new Document("a\nb");
    const history = new History();
    const before: Selection = { ranges: [{ anchor: 1, head: 1 }, { anchor: 3, head: 3 }], primary: 1 };
    const after: Selection = { ranges: [{ anchor: 2, head: 2 }, { anchor: 5, head: 5 }], primary: 1 };
    history.begin(before, "type", 0);
    history.apply(doc, 3, 3, "!");
    history.apply(doc, 1, 1, "!");
    history.end(after, 0);
    expect(doc.toString()).toBe("a!\nb!");
    const undone = history.undo(doc);
    expect(doc.toString()).toBe("a\nb");
    expect(undone?.selection).toEqual(before);
    expect(undone?.from).toBe(1);
    const redone = history.redo(doc);
    expect(doc.toString()).toBe("a!\nb!");
    expect(redone?.selection).toEqual(after);
  });

  it("merges quick typing and splits on pauses, kinds and cursor jumps", () => {
    const doc = new Document("");
    const history = new History();
    const type = (text: string, at: number, now: number) => {
      history.begin(selectionOf(at), "type", now);
      history.apply(doc, at, at, text);
      history.end(selectionOf(at + 1), now);
    };
    type("a", 0, 0);
    type("b", 1, 100);
    type("c", 2, 1000);
    expect(doc.toString()).toBe("abc");
    history.undo(doc);
    expect(doc.toString()).toBe("ab");
    history.undo(doc);
    expect(doc.toString()).toBe("");
    type("x", 0, 2000);
    type("y", 0, 2100);
    history.undo(doc);
    expect(doc.toString()).toBe("x");
  });
});
