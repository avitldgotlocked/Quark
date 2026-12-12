import type { Tokenizer } from "../stream";
import { cLike } from "./behavior";
import { classifyIdent } from "./classify";

const KEYWORDS = new Set([
  "as", "async", "await", "break", "const", "continue", "crate", "dyn", "else", "enum", "extern", "false", "fn",
  "for", "if", "impl", "in", "let", "loop", "match", "mod", "move", "mut", "pub", "ref", "return", "self", "Self",
  "static", "struct", "super", "trait", "true", "type", "unsafe", "use", "where", "while",
]);

export const rustTokenizer: Tokenizer = {
  name: "rust",
  behavior: cLike({ triggerCharacters: [".", ":", "<"] }),
  startState: () => ({ string: false, raw: -1, block: 0 }),
  token(stream, state) {
    const block = Number(state.block ?? 0);
    if (block > 0) {
      if (stream.match("/*")) state.block = block + 1;
      else if (stream.match("*/")) state.block = block - 1;
      else stream.next();
      return "comment";
    }
    if (state.string) {
      while (!stream.eol()) {
        if (stream.match("\\")) {
          stream.next();
          continue;
        }
        if (stream.match('"')) {
          state.string = false;
          break;
        }
        stream.next();
      }
      return "string";
    }
    const raw = Number(state.raw ?? -1);
    if (raw >= 0) {
      const closer = `${"#".repeat(raw)}"`;
      if (stream.match(closer)) state.raw = -1;
      else stream.skipToEnd();
      return "string";
    }
    if (stream.eatSpace()) return null;
    if (stream.match("//")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match("/*")) {
      state.block = 1;
      return "comment";
    }
    if (stream.match(/^r(#*)"/)) {
      const marks = stream.current().slice(1, -1).length;
      state.raw = marks;
      return "string";
    }
    if (stream.peek() === '"') {
      stream.next();
      state.string = true;
      return "string";
    }
    if (stream.peek() === "#") {
      stream.next();
      if (stream.peek() === "!") stream.next();
      if (stream.peek() === "[") {
        stream.next();
        let depth = 1;
        while (!stream.eol() && depth > 0) {
          const char = stream.next();
          if (char === "[") depth += 1;
          else if (char === "]") depth -= 1;
        }
      }
      return "attribute";
    }
    if (stream.match(/^'[^'\\]'/) || stream.match(/^'\\.'/)) return "string";
    if (stream.match(/^'\w+/)) return "type";
    if (stream.match(/^(?:0x[\da-fA-F_]+|0b[01_]+|\d[\d_]*(?:\.\d[\d_]*)?)/)) return "number";
    if (stream.match(/^[A-Za-z_]\w*/)) {
      const word = stream.current();
      if (KEYWORDS.has(word)) return "keyword";
      return classifyIdent(stream.string, stream.pos, word, true);
    }
    if (stream.match(/^(?:::|=>|->|&&|\|\||[+\-*/%=<>!&|^~?:]+)/)) return "operator";
    stream.next();
    return "punctuation";
  },
};
