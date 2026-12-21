import { describe, expect, it } from "vitest";
import { Document } from "./document";

function lines(doc: Document): string[] {
  const out: string[] = [];
  for (let number = 1; number <= doc.lineCount; number += 1) out.push(doc.line(number).text);
  return out;
}

describe("Document", () => {
  it("indexes lines", () => {
    const doc = new Document("a\nbc\n\nd");
    expect(doc.lineCount).toBe(4);
    expect(lines(doc)).toEqual(["a", "bc", "", "d"]);
    expect(doc.lineAt(3).number).toBe(2);
    expect(doc.lineAt(5).number).toBe(3);
    expect(doc.lineAt(100).number).toBe(4);
  });

  it("keeps the line index right across many random edits", () => {
    let text = "alpha\nbeta\ngamma\n\ndelta";
    const doc = new Document(text);
    let seed = 7;
    const random = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % Math.max(1, max);
    };
    const pool = ["", "x", "\n", "ab\ncd", "\n\n", "é", "😀"];
    for (let step = 0; step < 2000; step += 1) {
      const from = random(text.length + 1);
      const to = Math.min(text.length, from + random(6));
      const insert = pool[random(pool.length)] ?? "";
      doc.replace(from, to, insert);
      text = text.slice(0, from) + insert + text.slice(to);
      if (step % 97 === 0) {
        expect(doc.toString()).toBe(text);
        expect(lines(doc)).toEqual(text.split("\n"));
      }
    }
    expect(doc.toString()).toBe(text);
    expect(doc.length).toBe(text.length);
    expect(lines(doc)).toEqual(text.split("\n"));
  });

  it("bumps the version and refreshes the cached text", () => {
    const doc = new Document("abc");
    const version = doc.version;
    expect(doc.toString()).toBe("abc");
    doc.replace(1, 2, "XY");
    expect(doc.version).toBe(version + 1);
    expect(doc.toString()).toBe("aXYc");
    doc.replace(0, 0, "");
    expect(doc.version).toBe(version + 1);
  });
});
