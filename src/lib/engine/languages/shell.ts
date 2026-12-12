import type { Tokenizer } from "../stream";
import type { LanguageBehavior } from "../stream";

const KEYWORDS = new Set([
  "if", "then", "else", "elif", "fi", "case", "esac", "for", "select", "while", "until", "do", "done", "in",
  "function", "time", "coproc", "return", "exit", "break", "continue", "local", "export", "readonly", "declare",
  "typeset", "unset", "shift", "source", "alias", "unalias", "true", "false",
]);

function shellBehavior(): LanguageBehavior {
  return {
    comments: { line: "#" },
    brackets: [["(", ")"], ["[", "]"], ["{", "}"], ['"', '"'], ["'", "'"]],
    indent: { increase: /\b(?:then|do|\{)\s*$/, decrease: /^\s*(?:fi|done|esac|elif|else|\})\b/ },
    folding: { offSide: true },
    triggerCharacters: [],
  };
}

export const shellTokenizer: Tokenizer = {
  name: "shell",
  behavior: shellBehavior(),
  startState: () => ({ string: "" }),
  token(stream, state) {
    if (state.string) {
      const quote = String(state.string);
      while (!stream.eol()) {
        if (quote === '"' && stream.match("\\")) stream.next();
        else if (stream.match(quote)) {
          state.string = "";
          break;
        } else stream.next();
      }
      return "string";
    }
    if (stream.eatSpace()) return null;
    if (stream.match("#")) {
      stream.skipToEnd();
      return "comment";
    }
    const quote = stream.peek();
    if (quote === '"' || quote === "'") {
      state.string = stream.next() ?? "";
      return "string";
    }
    if (stream.match(/^\$[A-Za-z_]\w*/)) return "variableName";
    if (stream.match(/^\d+(?:\.\d+)?/)) return "number";
    if (stream.match(/^[A-Za-z_]\w*/)) return KEYWORDS.has(stream.current()) ? "keyword" : "variableName";
    stream.next();
    return "punctuation";
  },
};
