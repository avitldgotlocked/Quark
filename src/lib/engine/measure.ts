export type Rect = { left: number; right: number; top: number; bottom: number };

let canvas: HTMLCanvasElement | null = null;

export function measureWidth(text: string, font: string): number {
  canvas ??= document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return text.length * 8;
  context.font = font;
  return context.measureText(text).width;
}

export function expandTabs(text: string, tabSize: number): string {
  let out = "";
  let column = 0;
  for (const char of text) {
    if (char === "\t") {
      const size = tabSize - (column % tabSize);
      out += " ".repeat(size);
      column += size;
    } else {
      out += char;
      column += 1;
    }
  }
  return out;
}

export function offsetFromX(text: string, x: number, font: string, tabSize: number): number {
  let cursor = 0;
  let previous = 0;
  while (cursor < text.length) {
    const next = text.charCodeAt(cursor) >= 0xd800 && text.charCodeAt(cursor) <= 0xdbff ? cursor + 2 : cursor + 1;
    const width = measureWidth(expandTabs(text.slice(0, next), tabSize), font);
    if (previous + (width - previous) / 2 > x) return cursor;
    previous = width;
    cursor = next;
  }
  return text.length;
}

function tokenSpans(code: HTMLElement): HTMLElement[] {
  return [...code.querySelectorAll<HTMLElement>(":scope > [data-from]")];
}

function textNodeOf(span: HTMLElement): Text | null {
  const last = span.lastChild;
  return last instanceof Text ? last : null;
}

export function domPoint(code: HTMLElement, local: number, bias: -1 | 1 = 1): { node: Text; offset: number } | null {
  const spans = tokenSpans(code);
  let fallback: { node: Text; offset: number } | null = null;
  for (const span of spans) {
    const from = Number(span.dataset.from);
    const to = Number(span.dataset.to);
    const node = textNodeOf(span);
    if (!node) continue;
    if (local > from && local < to) return { node, offset: local - from };
    if (local === from && bias > 0) return { node, offset: 0 };
    if (local === to) {
      fallback = { node, offset: to - from };
      if (bias < 0) return fallback;
    }
    if (local === from && !fallback) fallback = { node, offset: 0 };
  }
  return fallback;
}

export function localFromDom(code: HTMLElement, node: Node, offset: number): number | null {
  let element: Node | null = node;
  let inner = offset;
  if (node instanceof Text) element = node.parentElement;
  else if (node instanceof HTMLElement && node.dataset.from === undefined) {
    const spans = tokenSpans(code);
    if (node === code) {
      const children = [...code.childNodes];
      for (let index = Math.min(offset, children.length) - 1; index >= 0; index -= 1) {
        const child = children[index];
        if (child instanceof HTMLElement && child.dataset.to !== undefined) return Number(child.dataset.to);
      }
      return spans.length > 0 ? Number(spans[0]?.dataset.from ?? 0) : 0;
    }
  }
  if (!(element instanceof HTMLElement)) return null;
  const span = element.closest<HTMLElement>("[data-from]");
  if (!span || !code.contains(span)) return null;
  const from = Number(span.dataset.from);
  const to = Number(span.dataset.to);
  if (!(node instanceof Text)) inner = offset > 0 ? to - from : 0;
  return Math.min(to, from + inner);
}

export function caretFromPoint(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (typeof doc.caretPositionFromPoint === "function") {
    const position = doc.caretPositionFromPoint(x, y);
    if (position) return { node: position.offsetNode, offset: position.offset };
  }
  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(x, y);
    if (range) return { node: range.startContainer, offset: range.startOffset };
  }
  return null;
}

export function clientRectsBetween(start: { node: Text; offset: number }, end: { node: Text; offset: number }): DOMRect[] {
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  return [...range.getClientRects()].filter((rect) => rect.width > 0 || rect.height > 0);
}

export function caretRect(point: { node: Text; offset: number }): DOMRect | null {
  const range = document.createRange();
  range.setStart(point.node, point.offset);
  range.setEnd(point.node, point.offset);
  const rects = range.getClientRects();
  const rect = rects[rects.length - 1] ?? range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0 && rect.left === 0 && rect.top === 0) {
    const length = point.node.length;
    if (length === 0) return null;
    const wide = document.createRange();
    if (point.offset < length) {
      wide.setStart(point.node, point.offset);
      wide.setEnd(point.node, point.offset + 1);
      const box = wide.getBoundingClientRect();
      return new DOMRect(box.left, box.top, 0, box.height);
    }
    wide.setStart(point.node, point.offset - 1);
    wide.setEnd(point.node, point.offset);
    const box = wide.getBoundingClientRect();
    return new DOMRect(box.right, box.top, 0, box.height);
  }
  return rect;
}

export function visualLines(rects: readonly DOMRect[], rowTop: number, lineHeight: number): Map<number, { left: number; right: number }> {
  const lines = new Map<number, { left: number; right: number }>();
  for (const rect of rects) {
    const middle = (rect.top + rect.bottom) / 2;
    const index = Math.max(0, Math.floor((middle - rowTop) / lineHeight));
    const current = lines.get(index);
    if (current) {
      current.left = Math.min(current.left, rect.left);
      current.right = Math.max(current.right, rect.right);
    } else lines.set(index, { left: rect.left, right: rect.right });
  }
  return lines;
}
