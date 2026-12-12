export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function stepForward(text: string, index: number): number {
  if (index >= text.length) return text.length;
  const code = text.charCodeAt(index);
  if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) return index + 2;
  return index + 1;
}

export function stepBackward(text: string, index: number): number {
  if (index <= 0) return 0;
  const previous = text.charCodeAt(index - 1);
  if (previous >= 0xdc00 && previous <= 0xdfff && index >= 2) {
    const high = text.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) return index - 2;
  }
  return index - 1;
}

export function codePointAt(text: string, index: number): number {
  if (index < 0 || index >= text.length) return -1;
  const code = text.charCodeAt(index);
  if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
    const low = text.charCodeAt(index + 1);
    if (low >= 0xdc00 && low <= 0xdfff) return (code - 0xd800) * 0x400 + (low - 0xdc00) + 0x10000;
  }
  return code;
}

export function isWordChar(text: string, index: number): boolean {
  const point = codePointAt(text, index);
  if (point < 0) return false;
  if (point === 95) return true;
  return /\p{L}|\p{N}/u.test(String.fromCodePoint(point));
}

export type CharClass = "space" | "word" | "other";

export function charClass(text: string, index: number): CharClass {
  if (index < 0 || index >= text.length) return "other";
  const point = codePointAt(text, index);
  if (point === 32 || point === 9 || point === 10 || point === 13) return "space";
  if (isWordChar(text, index)) return "word";
  return "other";
}

export function columnOf(line: string, index: number, tabSize: number): number {
  const end = clamp(index, 0, line.length);
  let column = 0;
  for (let cursor = 0; cursor < end; cursor += 1) {
    column += line.charCodeAt(cursor) === 9 ? tabSize - (column % tabSize) : 1;
  }
  return column;
}

export function offsetAtColumn(line: string, column: number, tabSize: number): number {
  let cursor = 0;
  let current = 0;
  const target = Math.max(0, column);
  while (cursor < line.length && current < target) {
    const width = line.charCodeAt(cursor) === 9 ? tabSize - (current % tabSize) : 1;
    if (current + width > target) break;
    current += width;
    cursor += line.charCodeAt(cursor) >= 0xd800 && line.charCodeAt(cursor) <= 0xdbff ? 2 : 1;
    if (cursor > line.length) cursor = line.length;
  }
  return cursor;
}
