type Source = 0 | 1;

type Piece = {
  source: Source;
  start: number;
  length: number;
  breaks: number[];
};

export type Line = {
  number: number;
  from: number;
  to: number;
  text: string;
};

const ORIGINAL: Source = 0;
const ADDED: Source = 1;

function lineBreaks(text: string, start: number, length: number): number[] {
  const found: number[] = [];
  const end = start + length;
  for (let index = start; index < end; index += 1) {
    if (text.charCodeAt(index) === 10) found.push(index - start);
  }
  return found;
}

function splitPiece(piece: Piece, local: number): [Piece, Piece] {
  return [
    {
      source: piece.source,
      start: piece.start,
      length: local,
      breaks: piece.breaks.filter((offset) => offset < local),
    },
    {
      source: piece.source,
      start: piece.start + local,
      length: piece.length - local,
      breaks: piece.breaks.filter((offset) => offset >= local).map((offset) => offset - local),
    },
  ];
}

export class Document {
  private original: string;
  private added = "";
  private pieces: Piece[] = [];
  private starts: number[] = [0];
  private cached: string | null = null;
  length = 0;
  version = 0;

  constructor(text = "") {
    this.original = text;
    if (text.length > 0) {
      this.pieces = [
        { source: ORIGINAL, start: 0, length: text.length, breaks: lineBreaks(text, 0, text.length) },
      ];
    }
    this.reindex();
  }

  get lineCount(): number {
    return this.starts.length;
  }

  get addedLength(): number {
    return this.added.length;
  }

  get pieceCount(): number {
    return this.pieces.length;
  }

  toString(): string {
    this.cached ??= this.slice(0, this.length);
    return this.cached;
  }

  slice(from: number, to: number): string {
    const start = clamp(from, 0, this.length);
    const end = clamp(to, 0, this.length);
    if (start >= end) return "";
    let offset = 0;
    let out = "";
    for (const piece of this.pieces) {
      const pieceEnd = offset + piece.length;
      if (pieceEnd > start && offset < end) {
        const pieceStart = piece.start + Math.max(0, start - offset);
        const pieceStop = piece.start + Math.min(piece.length, end - offset);
        out += this.buffer(piece.source).slice(pieceStart, pieceStop);
      }
      if (offset >= end) break;
      offset = pieceEnd;
    }
    return out;
  }

  charCodeAt(index: number): number {
    if (index < 0 || index >= this.length) return -1;
    let offset = 0;
    for (const piece of this.pieces) {
      const pieceEnd = offset + piece.length;
      if (index < pieceEnd) return this.buffer(piece.source).charCodeAt(piece.start + (index - offset));
      offset = pieceEnd;
    }
    return -1;
  }

  replace(from: number, to: number, text: string) {
    let start = clamp(Math.floor(from), 0, this.length);
    let end = clamp(Math.floor(to), 0, this.length);
    if (start > end) {
      const swap = start;
      start = end;
      end = swap;
    }
    if (start === end && text.length === 0) return;
    const next: Piece[] = [];
    let offset = 0;
    let inserted = false;
    const insertPiece = () => {
      if (!text || inserted) return;
      const at = this.added.length;
      this.added += text;
      next.push({ source: ADDED, start: at, length: text.length, breaks: lineBreaks(text, 0, text.length) });
      inserted = true;
    };
    for (const piece of this.pieces) {
      const pieceEnd = offset + piece.length;
      if (pieceEnd <= start) {
        next.push(piece);
      } else if (offset >= end) {
        insertPiece();
        next.push(piece);
      } else {
        if (offset < start) next.push(splitPiece(piece, start - offset)[0]);
        insertPiece();
        if (pieceEnd > end) next.push(splitPiece(piece, end - offset)[1]);
      }
      offset = pieceEnd;
    }
    insertPiece();
    this.pieces = next.filter((piece) => piece.length > 0);
    this.shiftStarts(start, end, text);
    this.length += text.length - (end - start);
    this.cached = null;
    this.version += 1;
    if (this.pieces.length > 400) this.compact();
  }

  line(number: number): Line {
    const index = Math.min(this.lineCount, Math.max(1, Math.floor(number))) - 1;
    const from = this.starts[index] ?? 0;
    const to = index + 1 < this.starts.length ? this.starts[index + 1] - 1 : this.length;
    return { number: index + 1, from, to, text: this.slice(from, to) };
  }

  lineAt(offset: number): Line {
    const at = clamp(Math.floor(offset), 0, this.length);
    let low = 0;
    let high = this.starts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if ((this.starts[mid] ?? 0) <= at) low = mid;
      else high = mid - 1;
    }
    return this.line(low + 1);
  }

  private buffer(source: Source): string {
    return source === ORIGINAL ? this.original : this.added;
  }

  private shiftStarts(start: number, end: number, text: string) {
    const delta = text.length - (end - start);
    let low = 0;
    let high = this.starts.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if ((this.starts[mid] ?? 0) <= start) low = mid + 1;
      else high = mid;
    }
    let skip = low;
    while (skip < this.starts.length && (this.starts[skip] ?? 0) <= end) skip += 1;
    const added: number[] = [];
    for (let index = text.indexOf("\n"); index >= 0; index = text.indexOf("\n", index + 1)) added.push(start + index + 1);
    const tail = this.starts.slice(skip);
    for (let index = 0; index < tail.length; index += 1) tail[index] = (tail[index] ?? 0) + delta;
    this.starts.length = low;
    for (const value of added) this.starts.push(value);
    for (const value of tail) this.starts.push(value);
  }

  private reindex() {
    const starts = [0];
    let offset = 0;
    for (const piece of this.pieces) {
      for (const mark of piece.breaks) starts.push(offset + mark + 1);
      offset += piece.length;
    }
    this.starts = starts;
    this.length = offset;
  }

  private compact() {
    const text = this.toString();
    this.original = text;
    this.added = "";
    this.pieces =
      text.length > 0
        ? [{ source: ORIGINAL, start: 0, length: text.length, breaks: lineBreaks(text, 0, text.length) }]
        : [];
    this.reindex();
    this.cached = text;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
