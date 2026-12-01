export type DiffPart = { text: string; changed: boolean };

export type DiffSide = {
  lines: DiffPart[][];
  kind: "same" | "remove" | "add" | "pad";
  label: string;
};

export type DiffPair = {
  left: DiffSide;
  right: DiffSide;
};

type Op = { op: "equal" | "del" | "ins"; text: string };

function fileLines(text: string): string[] {
  if (!text) return [];
  const parts = text.split("\n");
  if (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
  return parts;
}

function fallback(a: string[], b: string[]): Op[] {
  const ops: Op[] = [];
  const shared = Math.min(a.length, b.length);
  for (let index = 0; index < shared; index += 1) {
    if (a[index] === b[index]) ops.push({ op: "equal", text: a[index] });
    else {
      ops.push({ op: "del", text: a[index] });
      ops.push({ op: "ins", text: b[index] });
    }
  }
  for (let index = shared; index < a.length; index += 1) ops.push({ op: "del", text: a[index] });
  for (let index = shared; index < b.length; index += 1) ops.push({ op: "ins", text: b[index] });
  return ops;
}

function lineOps(a: string[], b: string[]): Op[] {
  const width = a.length;
  const height = b.length;
  if (width * height > 1_500_000) return fallback(a, b);
  const scores: number[][] = Array.from({ length: width + 1 }, () => new Array<number>(height + 1).fill(0));
  for (let i = width - 1; i >= 0; i -= 1) {
    for (let j = height - 1; j >= 0; j -= 1) {
      scores[i][j] = a[i] === b[j] ? scores[i + 1][j + 1] + 1 : Math.max(scores[i + 1][j], scores[i][j + 1]);
    }
  }
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < width && j < height) {
    if (a[i] === b[j]) {
      ops.push({ op: "equal", text: a[i] });
      i += 1;
      j += 1;
    } else if (scores[i + 1][j] >= scores[i][j + 1]) {
      ops.push({ op: "del", text: a[i] });
      i += 1;
    } else {
      ops.push({ op: "ins", text: b[j] });
      j += 1;
    }
  }
  while (i < width) ops.push({ op: "del", text: a[i++] });
  while (j < height) ops.push({ op: "ins", text: b[j++] });
  return ops;
}

function parts(before: string, after: string): { left: DiffPart[]; right: DiffPart[] } {
  let start = 0;
  const limit = Math.min(before.length, after.length);
  while (start < limit && before[start] === after[start]) start += 1;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  return {
    left: span(before.slice(0, start), before.slice(start, endBefore), before.slice(endBefore)),
    right: span(after.slice(0, start), after.slice(start, endAfter), after.slice(endAfter)),
  };
}

function span(prefix: string, changed: string, suffix: string): DiffPart[] {
  const pieces: DiffPart[] = [];
  if (prefix) pieces.push({ text: prefix, changed: false });
  if (changed) pieces.push({ text: changed, changed: true });
  if (suffix) pieces.push({ text: suffix, changed: false });
  if (pieces.length === 0) pieces.push({ text: "", changed: false });
  return pieces;
}

function plain(text: string): DiffPart[] {
  return [{ text, changed: false }];
}

function one(parts: DiffPart[], kind: DiffSide["kind"], label = ""): DiffSide {
  return { lines: [parts], kind, label };
}

function block(lines: string[], kind: DiffSide["kind"]): DiffSide {
  return { lines: lines.map((line) => plain(line)), kind, label: "" };
}

function pad(label: string): DiffSide {
  return { lines: [], kind: "pad", label };
}

export function alignLines(before: string, after: string): DiffPair[] {
  const ops = lineOps(fileLines(before), fileLines(after));
  const pairs: DiffPair[] = [];
  let index = 0;
  while (index < ops.length) {
    if (ops[index].op === "equal") {
      const text = plain(ops[index].text);
      pairs.push({ left: one(text, "same"), right: one(plain(ops[index].text), "same") });
      index += 1;
      continue;
    }
    const removed: string[] = [];
    const added: string[] = [];
    while (index < ops.length && ops[index].op === "del") removed.push(ops[index++].text);
    while (index < ops.length && ops[index].op === "ins") added.push(ops[index++].text);
    const paired = Math.min(removed.length, added.length);
    for (let row = 0; row < paired; row += 1) {
      const split = parts(removed[row], added[row]);
      pairs.push({ left: one(split.left, "remove"), right: one(split.right, "add") });
    }
    if (removed.length > paired) {
      pairs.push({ left: block(removed.slice(paired), "remove"), right: pad("Removed") });
    }
    if (added.length > paired) {
      pairs.push({ left: pad("Added"), right: block(added.slice(paired), "add") });
    }
  }
  return pairs;
}
