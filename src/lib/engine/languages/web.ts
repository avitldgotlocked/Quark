import { colorAt } from "../color";
import type { Tokenizer } from "../stream";
import { cLike, cssBehavior, htmlBehavior, markdownBehavior } from "./behavior";

const GO = new Set([
  "break", "case", "chan", "const", "continue", "default", "defer", "else", "fallthrough", "for", "func", "go", "goto",
  "if", "import", "interface", "map", "package", "range", "return", "select", "struct", "switch", "type", "var",
  "true", "false", "nil",
]);

const PHP = new Set([
  "abstract", "and", "array", "as", "break", "callable", "case", "catch", "class", "clone", "const", "continue",
  "declare", "default", "do", "echo", "else", "elseif", "empty", "enddeclare", "endfor", "endforeach", "endif",
  "endswitch", "endwhile", "enum", "extends", "final", "finally", "fn", "for", "foreach", "function", "global",
  "if", "implements", "include", "include_once", "instanceof", "insteadof", "interface", "isset", "list", "match",
  "namespace", "new", "or", "print", "private", "protected", "public", "readonly", "require", "require_once",
  "return", "static", "switch", "throw", "trait", "try", "unset", "use", "var", "while", "xor", "yield", "true",
  "false", "null",
]);

export const htmlTokenizer: Tokenizer = {
  name: "html",
  behavior: htmlBehavior(),
  startState: () => ({ mode: "text", quote: "", pending: "", attr: "", block: false, string: "", value: false }),
  token(stream, state) {
    if (state.mode === "style") {
      if (!state.string && !state.block && stream.match(/^<\/style\b/i)) {
        state.mode = "tag";
        state.pending = "";
        return "tag";
      }
      return cssTokenizer.token(stream, state);
    }
    if (state.mode === "styleAttr") {
      if (!state.string && !state.block && stream.peek() === state.quote) {
        stream.next();
        state.mode = "tag";
        state.quote = "";
        state.string = "";
        return "string";
      }
      return cssTokenizer.token(stream, state);
    }
    if (state.quote) {
      if (stream.match("\\")) stream.next();
      else if (stream.match(String(state.quote))) state.quote = "";
      else stream.next();
      return "string";
    }
    if (state.mode === "comment") {
      if (stream.match("-->")) state.mode = "text";
      else stream.skipToEnd();
      return "comment";
    }
    if (state.mode === "tag") {
      if (stream.eatSpace()) return null;
      if (stream.peek() === '"' || stream.peek() === "'") {
        state.quote = stream.next() ?? "";
        if (state.attr === "style") {
          state.mode = "styleAttr";
          state.value = false;
          state.string = "";
          state.block = false;
        }
        return "string";
      }
      if (stream.match("/>") || stream.match(">")) {
        const styled = stream.current() === ">" && state.pending === "style";
        state.pending = "";
        state.mode = styled ? "style" : "text";
        state.value = false;
        state.string = "";
        state.block = false;
        return "punctuation";
      }
      if (stream.match(/^[A-Za-z_:][\w:.-]*/)) {
        state.attr = stream.current().toLowerCase();
        return "attribute";
      }
      if (stream.match(/^=/)) return "operator";
      stream.next();
      return "punctuation";
    }
    if (stream.match("<!--")) {
      state.mode = "comment";
      return "comment";
    }
    if (stream.match(/<\/?[A-Za-z][\w:-]*/)) {
      const raw = stream.current().replace(/^<\/?/, "");
      state.pending = stream.current().startsWith("</") || raw.toLowerCase() !== "style" ? "" : "style";
      state.attr = "";
      state.mode = "tag";
      return "tag";
    }
    stream.next();
    return null;
  },
};

export const cssTokenizer: Tokenizer = {
  name: "css",
  behavior: cssBehavior(),
  startState: () => ({ block: false, string: "", value: false }),
  token(stream, state) {
    if (state.block) {
      while (!stream.eol() && !stream.match("*/")) stream.next();
      if (stream.current().endsWith("*/")) state.block = false;
      return "comment";
    }
    if (state.string) {
      if (stream.match("\\")) stream.next();
      else if (stream.match(String(state.string))) state.string = "";
      else stream.next();
      return "string";
    }
    if (stream.eatSpace()) return null;
    if (stream.match("/*")) {
      state.block = true;
      return "comment";
    }
    const quote = stream.peek();
    if (quote === '"' || quote === "'") {
      state.string = stream.next() ?? "";
      return "string";
    }
    if (stream.match(/^url\(/i)) {
      let depth = 1;
      while (!stream.eol() && depth > 0) {
        const char = stream.peek();
        if (char === '"' || char === "'") {
          const mark = stream.next();
          while (!stream.eol() && stream.peek() !== mark) {
            if (stream.peek() === "\\") stream.next();
            stream.next();
          }
          if (!stream.eol()) stream.next();
          continue;
        }
        if (char === "(") depth += 1;
        else if (char === ")") depth -= 1;
        stream.next();
      }
      return "string";
    }
    if (stream.match(":")) {
      state.value = true;
      return "punctuation";
    }
    if (stream.match(";") || stream.match("{") || stream.match("}")) {
      state.value = false;
      return "punctuation";
    }
    if (state.value || stream.peek() === "#") {
      const color = colorAt(stream.string, stream.pos);
      if (color && (state.value || color.form.kind === "hex")) {
        stream.pos = color.to;
        return "atom";
      }
    }
    if (stream.match(/^-?\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|ch|ex)?/)) return "number";
    if (stream.match(/^[.#][A-Za-z_-][\w-]*/)) return "typeName";
    if (stream.match(/^[A-Za-z_-][\w-]*/)) return stream.peek() === ":" ? "property" : "variableName";
    stream.next();
    return "punctuation";
  },
};

export const markdownTokenizer: Tokenizer = {
  name: "markdown",
  behavior: markdownBehavior(),
  startState: () => ({ fence: "" }),
  token(stream, state) {
    const fence = String(state.fence ?? "");
    if (fence) {
      if (stream.sol() && stream.match(fence)) state.fence = "";
      else stream.skipToEnd();
      return "string";
    }
    if (stream.sol() && (stream.match("```") || stream.match("~~~"))) {
      state.fence = stream.current();
      stream.skipToEnd();
      return "string";
    }
    if (stream.sol() && stream.match(/^#{1,6}\s+\S*/)) return "heading";
    if (stream.sol() && stream.match(/^>\s?/)) return "meta";
    if (stream.match(/^\*\*[^*]+\*\*/) || stream.match(/^__[^_]+__/)) return "strong";
    if (stream.match(/^`[^`]+`/)) return "string";
    if (stream.match(/^\[[^\]]+\]\([^)]+\)/)) return "link";
    stream.next();
    return null;
  },
};

export const goTokenizer: Tokenizer = {
  name: "go",
  behavior: cLike(),
  startState: () => ({ string: "", raw: false, block: false }),
  token(stream, state) {
    if (state.block) {
      while (!stream.eol() && !stream.match("*/")) stream.next();
      if (stream.current().endsWith("*/")) state.block = false;
      return "comment";
    }
    if (state.raw) {
      if (stream.match("`")) state.raw = false;
      else stream.skipToEnd();
      return "string";
    }
    if (state.string) {
      while (!stream.eol()) {
        if (stream.match("\\")) stream.next();
        else if (stream.match('"')) {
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
    if (stream.peek() === "`") {
      stream.next();
      state.raw = true;
      return "string";
    }
    if (stream.peek() === '"') {
      stream.next();
      state.string = '"';
      return "string";
    }
    if (stream.match(/^\d+(?:\.\d+)?/)) return "number";
    if (stream.match(/^[A-Za-z_]\w*/)) return GO.has(stream.current()) ? "keyword" : "variableName";
    stream.next();
    return "punctuation";
  },
};

export const phpTokenizer: Tokenizer = {
  name: "php",
  behavior: cLike(),
  startState: () => ({ php: false, string: "", block: false }),
  token(stream, state) {
    if (!state.php) {
      if (stream.match("<?php") || stream.match("<?=")) {
        state.php = true;
        return "meta";
      }
      if (stream.match("<?")) {
        state.php = true;
        return "meta";
      }
      stream.skipToEnd();
      return null;
    }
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
    if (stream.match("?>")) {
      state.php = false;
      return "meta";
    }
    if (stream.eatSpace()) return null;
    if (stream.match("//") || stream.match("#")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match("/*")) {
      state.block = true;
      return "comment";
    }
    const quote = stream.peek();
    if (quote === '"' || quote === "'") {
      state.string = stream.next() ?? "";
      return "string";
    }
    if (stream.match(/^\$[A-Za-z_]\w*/)) return "variableName";
    if (stream.match(/^\d+(?:\.\d+)?/)) return "number";
    if (stream.match(/^[A-Za-z_]\w*/)) return PHP.has(stream.current()) ? "keyword" : "variableName";
    stream.next();
    return "punctuation";
  },
};
