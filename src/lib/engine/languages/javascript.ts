import type { Tokenizer } from "../stream";
import { cLike } from "./behavior";
import { classifyIdent } from "./classify";

const SHARED = new Set([
  "break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else", "export",
  "extends", "false", "finally", "for", "function", "if", "import", "in", "instanceof", "new", "null", "return",
  "super", "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with", "yield", "of",
  "await", "async", "let", "static",
]);

const TYPESCRIPT = new Set([
  ...SHARED, "type", "interface", "public", "private", "protected", "implements", "enum", "namespace", "declare",
  "readonly", "abstract", "as", "is", "keyof", "infer", "never", "unknown", "any",
]);

export function javascriptTokenizer(typescript = false): Tokenizer {
  const keywords = typescript ? TYPESCRIPT : SHARED;
  return {
    name: typescript ? "typescript" : "javascript",
    behavior: cLike(typescript ? { triggerCharacters: [".", "<"] } : {}),
    startState: () => ({ string: "", block: false }),
    token(stream, state) {
      if (state.block) {
        while (!stream.eol() && !stream.match("*/")) stream.next();
        if (stream.current().endsWith("*/")) state.block = false;
        return "comment";
      }
      if (state.string) {
        return readString(stream, state, String(state.string));
      }
      if (stream.eatSpace()) return null;
      if (stream.match("//")) {
        stream.skipToEnd();
        return "comment";
      }
      if (stream.match("/*")) {
        while (!stream.eol() && !stream.match("*/")) stream.next();
        state.block = !stream.current().endsWith("*/");
        return "comment";
      }
      const quote = stream.peek();
      if (quote === '"' || quote === "'" || quote === "`") {
        stream.next();
        state.string = quote;
        readString(stream, state, quote);
        return "string";
      }
      if (stream.match(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/)) return "number";
      if (stream.match(/^[A-Za-z_$][\w$]*/)) {
        const word = stream.current();
        return keywords.has(word) ? "keyword" : classifyIdent(stream.string, stream.pos, word);
      }
      if (stream.match(/^[+\-*/%=<>!&|^~?:]+/)) return "operator";
      stream.next();
      return "punctuation";
    },
  };
}

function readString(stream: { match: (pattern: string | RegExp) => unknown; next: () => string | undefined; eol: () => boolean }, state: Record<string, unknown>, quote: string): string {
  while (!stream.eol()) {
    if (stream.match("\\")) {
      stream.next();
      continue;
    }
    if (stream.match(quote)) {
      state.string = "";
      break;
    }
    stream.next();
  }
  return "string";
}
