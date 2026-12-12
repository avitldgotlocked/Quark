import type { Tokenizer } from "../stream";
import { pythonBehavior } from "./behavior";
import { classifyIdent } from "./classify";

const KEYWORDS = new Set([
  "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else", "except",
  "False", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "None", "nonlocal", "not",
  "or", "pass", "raise", "return", "True", "try", "while", "with", "yield",
]);

export const pythonTokenizer: Tokenizer = {
  name: "python",
  behavior: pythonBehavior(),
  startState: () => ({ string: "" }),
  token(stream, state) {
    const quote = String(state.string ?? "");
    if (quote) return finishPythonString(stream, state, quote);
    if (stream.eatSpace()) return null;
    if (stream.match("#")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match('"""') || stream.match("'''")) {
      state.string = stream.current();
      return finishPythonString(stream, state, String(state.string));
    }
    const starter = stream.peek();
    if (starter === '"' || starter === "'") {
      stream.next();
      state.string = starter;
      return finishPythonString(stream, state, starter);
    }
    if (stream.match(/^(?:0[xX][\da-fA-F]+|\d+(?:\.\d+)?)/)) return "number";
    if (stream.match(/^@[A-Za-z_]\w*/)) return "meta";
    if (stream.match(/^[A-Za-z_]\w*/)) {
      const word = stream.current();
      return KEYWORDS.has(word) ? "keyword" : classifyIdent(stream.string, stream.pos, word);
    }
    stream.next();
    return "punctuation";
  },
};

function finishPythonString(
  stream: { match: (pattern: string) => unknown; next: () => string | undefined; eol: () => boolean },
  state: Record<string, unknown>,
  quote: string,
): string {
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
