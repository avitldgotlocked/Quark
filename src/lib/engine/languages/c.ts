import type { Tokenizer } from "../stream";
import { cLike } from "./behavior";

const C = new Set([
  "auto", "break", "case", "char", "const", "continue", "default", "do", "double", "else", "enum", "extern",
  "float", "for", "goto", "if", "inline", "int", "long", "register", "restrict", "return", "short", "signed",
  "sizeof", "static", "struct", "switch", "typedef", "union", "unsigned", "void", "volatile", "while",
  "bool", "true", "false", "NULL",
]);

const EXTRA = new Set([
  "alignas", "alignof", "and", "and_eq", "asm", "atomic_cancel", "atomic_commit", "atomic_noexcept", "bitand",
  "bitor", "catch", "char8_t", "char16_t", "char32_t", "class", "co_await", "co_return", "co_yield", "compl",
  "concept", "const_cast", "consteval", "constexpr", "constinit", "decltype", "delete", "dynamic_cast",
  "explicit", "export", "friend", "mutable", "namespace", "new", "noexcept", "not", "not_eq", "operator",
  "or", "or_eq", "private", "protected", "public", "reflexpr", "reinterpret_cast", "requires", "static_assert",
  "static_cast", "template", "this", "thread_local", "throw", "try", "typeid", "typename", "using", "virtual",
  "wchar_t", "xor", "xor_eq", "nullptr", "override", "final",
]);

export function cTokenizer(cpp: boolean): Tokenizer {
  const words = cpp ? new Set([...C, ...EXTRA]) : C;
  return {
    name: cpp ? "cpp" : "c",
    behavior: cLike(),
    startState: () => ({ string: "", block: false }),
    token(stream, state) {
      if (state.block) {
        while (!stream.eol() && !stream.match("*/")) stream.next();
        if (stream.current().endsWith("*/")) state.block = false;
        return "comment";
      }
      if (state.string) {
        const quote = String(state.string);
        while (!stream.eol()) {
          if (stream.match("\\")) stream.next();
          else if (stream.match(quote)) {
            state.string = "";
            break;
          } else stream.next();
        }
        return "string";
      }
      if (stream.eatSpace()) return null;
      if (stream.match("//")) {
        stream.skipToEnd();
        return "comment";
      }
      if (stream.match("/*")) {
        state.block = true;
        return "comment";
      }
      if (stream.peek() === "#") {
        stream.skipToEnd();
        return "meta";
      }
      const quote = stream.peek();
      if (quote === '"' || quote === "'") {
        state.string = stream.next() ?? "";
        return "string";
      }
      if (stream.match(/^(?:0[xX][\da-fA-F]+|\d+(?:\.\d+)?)/)) return "number";
      if (stream.match(/^[A-Za-z_]\w*/)) return words.has(stream.current()) ? "keyword" : "variableName";
      stream.next();
      return "punctuation";
    },
  };
}
