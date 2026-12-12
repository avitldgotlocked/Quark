export class StringStream {
  pos = 0;
  start = 0;
  readonly string: string;
  private tabSize: number;

  constructor(string: string, tabSize = 4) {
    this.string = string;
    this.tabSize = tabSize;
  }

  eol(): boolean {
    return this.pos >= this.string.length;
  }

  sol(): boolean {
    return this.pos === 0;
  }

  peek(): string | undefined {
    return this.string[this.pos];
  }

  next(): string | undefined {
    if (this.pos >= this.string.length) return undefined;
    const char = this.string[this.pos];
    this.pos += 1;
    return char;
  }

  eat(match: string | RegExp): string | undefined {
    const char = this.peek();
    if (char === undefined) return undefined;
    const matched = typeof match === "string" ? char === match : match.test(char);
    if (!matched) return undefined;
    this.pos += 1;
    return char;
  }

  eatWhile(match: string | RegExp): boolean {
    const start = this.pos;
    while (this.eat(match)) {
      /* keep eating */
    }
    return this.pos > start;
  }

  eatSpace(): boolean {
    return this.eatWhile(/[ \t\r]/);
  }

  skipToEnd() {
    this.pos = this.string.length;
  }

  skipTo(char: string): boolean {
    const found = this.string.indexOf(char, this.pos);
    if (found < 0) return false;
    this.pos = found;
    return true;
  }

  backUp(count: number) {
    this.pos = Math.max(this.start, this.pos - count);
  }

  match(pattern: string | RegExp, consume = true, caseFold = false): boolean | string[] | null {
    if (typeof pattern === "string") {
      const slice = this.string.slice(this.pos, this.pos + pattern.length);
      const matched = caseFold ? slice.toLowerCase() === pattern.toLowerCase() : slice === pattern;
      if (!matched) return false;
      if (consume) this.pos += pattern.length;
      return true;
    }
    const flags = pattern.flags.replace(/[gy]/g, "");
    const expression = new RegExp(pattern.source, flags);
    const found = expression.exec(this.string.slice(this.pos));
    if (!found || found.index !== 0) return null;
    if (consume) this.pos += found[0].length;
    return found;
  }

  current(): string {
    return this.string.slice(this.start, this.pos);
  }

  column(): number {
    let column = 0;
    for (let index = 0; index < this.pos; index += 1) {
      column += this.string.charCodeAt(index) === 9 ? this.tabSize - (column % this.tabSize) : 1;
    }
    return column;
  }

  indentation(): number {
    let column = 0;
    for (let index = 0; index < this.string.length; index += 1) {
      const code = this.string.charCodeAt(index);
      if (code === 32) column += 1;
      else if (code === 9) column += this.tabSize - (column % this.tabSize);
      else break;
    }
    return column;
  }

  hideFirstChars(count: number) {
    this.pos = Math.max(this.pos, count);
    this.start = Math.max(this.start, count);
  }
}

export type TokenState = Record<string, unknown>;

export type LanguageBehavior = {
  comments?: { line?: string; block?: [string, string] };
  brackets?: [string, string][];
  wordPattern?: RegExp;
  indent?: { increase?: RegExp; decrease?: RegExp };
  /** Close an opening tag when `>` is typed, and indent around tags. */
  htmlTags?: boolean;
  folding?: { offSide?: boolean; markers?: { start: RegExp; end: RegExp } };
  triggerCharacters?: string[];
};

export type Tokenizer = {
  name?: string;
  startState?: () => TokenState;
  copyState?: (state: TokenState) => TokenState;
  token: (stream: StringStream, state: TokenState) => string | null;
  blankLine?: (state: TokenState) => void;
  languageData?: Record<string, unknown>;
  behavior?: LanguageBehavior;
};

export function behaviorOf(tokenizer: Tokenizer | null | undefined): LanguageBehavior {
  return tokenizer?.behavior ?? {};
}

export type TokenSpan = { from: number; to: number; type: string };

export function copyTokenState(tokenizer: Tokenizer, state: TokenState): TokenState {
  if (tokenizer.copyState) return tokenizer.copyState(state);
  return { ...state };
}

export function startTokenState(tokenizer: Tokenizer): TokenState {
  return tokenizer.startState ? tokenizer.startState() : {};
}

export function tokenizeLine(
  tokenizer: Tokenizer,
  state: TokenState,
  line: string,
): { spans: TokenSpan[]; state: TokenState } {
  const next = copyTokenState(tokenizer, state);
  if (!line) {
    tokenizer.blankLine?.(next);
    return { spans: [], state: next };
  }
  const stream = new StringStream(line);
  const spans: TokenSpan[] = [];
  let guard = 0;
  while (!stream.eol() && guard < line.length + 2) {
    guard += 1;
    stream.start = stream.pos;
    const type = tokenizer.token(stream, next);
    if (stream.pos <= stream.start) stream.next();
    if (stream.pos > stream.start && type) spans.push({ from: stream.start, to: stream.pos, type });
  }
  return { spans, state: next };
}
