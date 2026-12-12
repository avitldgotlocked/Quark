import type { Diagnostic } from "../providers";
import type { Tokenizer } from "../stream";
import { jsonBehavior } from "./behavior";

export const jsonTokenizer: Tokenizer = {
  name: "json",
  behavior: jsonBehavior(),
  startState: () => ({ string: false }),
  token(stream, state) {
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
    if (stream.eatSpace()) return null;
    if (stream.peek() === '"') {
      stream.next();
      state.string = true;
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
    if (stream.match(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/)) return "number";
    if (stream.match(/^(true|false|null)\b/)) return "atom";
    if (stream.match(/^[{}\[\]:,]/)) return "punctuation";
    stream.next();
    return "invalid";
  },
};

export function jsonDiagnostics(text: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  let index = 0;
  const stack: string[] = [];
  let expect: "value" | "key" | "colon" | "comma" = "value";

  const skip = () => {
    while (index < text.length && /\s/.test(text[index] ?? "")) index += 1;
  };
  const error = (from: number, to: number, message: string) => {
    diagnostics.push({ from, to: Math.max(to, from + 1), message, severity: "error" });
  };

  skip();
  while (index < text.length) {
    skip();
    if (index >= text.length) break;
    const char = text[index] ?? "";
    if (char === '"') {
      if (expect !== "value" && expect !== "key") error(index, index + 1, "Unexpected token");
      const start = index;
      index += 1;
      let closed = false;
      while (index < text.length) {
        if (text[index] === "\\") {
          index += 2;
          continue;
        }
        if (text[index] === '"') {
          closed = true;
          index += 1;
          break;
        }
        index += 1;
      }
      if (!closed) {
        error(start, text.length, "Unclosed string");
        break;
      }
      expect = expect === "key" ? "colon" : "comma";
      continue;
    }
    if (char === "{" || char === "[") {
      if (expect !== "value") error(index, index + 1, "Unexpected token");
      stack.push(char);
      expect = char === "{" ? "key" : "value";
      index += 1;
      continue;
    }
    if (char === "}" || char === "]") {
      const open = stack[stack.length - 1];
      const matches = (char === "}" && open === "{") || (char === "]" && open === "[");
      if (!matches || (expect === "colon")) error(index, index + 1, "Unexpected token");
      else stack.pop();
      expect = "comma";
      index += 1;
      continue;
    }
    if (char === ":") {
      if (expect !== "colon") error(index, index + 1, "Unexpected token");
      expect = "value";
      index += 1;
      continue;
    }
    if (char === ",") {
      if (expect !== "comma") error(index, index + 1, "Unexpected token");
      const next = text.slice(index + 1).match(/\S/);
      const upcoming = next ? text[index + 1 + (text.slice(index + 1).search(/\S/) ?? 0)] : "";
      if (upcoming === "}" || upcoming === "]" || upcoming === "") error(index, index + 1, "Trailing comma");
      const opener = stack[stack.length - 1];
      expect = opener === "{" ? "key" : "value";
      index += 1;
      continue;
    }
    const literal = text.slice(index).match(/^(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/);
    if (literal && expect === "value") {
      index += literal[0].length;
      expect = "comma";
      continue;
    }
    error(index, index + 1, "Unexpected token");
    index += 1;
  }
  if (stack.length > 0 && diagnostics.length === 0) {
    error(Math.max(0, text.length - 1), text.length, "Unclosed JSON");
  }
  if (text.trim() && stack.length === 0 && expect === "value" && diagnostics.length === 0) {
    error(0, Math.min(text.length, 1), "Unexpected token");
  }
  return diagnostics;
}
