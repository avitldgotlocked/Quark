import type { LanguageBehavior, StringStream, TokenState, Tokenizer } from "../stream";
import { cLike } from "./behavior";

const PAIRS: [string, string][] = [
  ["(", ")"],
  ["[", "]"],
  ["{", "}"],
  ['"', '"'],
  ["'", "'"],
];

function words(list: string[], also?: string[]) {
  return new Set(also ? [...list, ...also] : list);
}

function braceTokenizer(name: string, keywords: Set<string>, hash: boolean): Tokenizer {
  return {
    name,
    behavior: cLike(),
    startState: () => ({ string: "", block: false }),
    token(stream, state) {
      if (finishBlock(stream, state)) return "comment";
      if (finishString(stream, state)) return "string";
      if (stream.eatSpace()) return null;
      if (stream.match("//")) {
        stream.skipToEnd();
        return "comment";
      }
      if (stream.match("/*")) {
        state.block = true;
        return "comment";
      }
      if (hash && stream.peek() === "#") {
        stream.skipToEnd();
        return "meta";
      }
      const quote = stream.peek();
      if (quote === '"' || quote === "'") {
        state.string = stream.next() ?? "";
        return "string";
      }
      if (stream.match(/^(?:0[xX][\da-fA-F]+|\d+(?:\.\d+)?)/)) return "number";
      if (stream.match(/^[A-Za-z_]\w*/)) return keywords.has(stream.current()) ? "keyword" : "variableName";
      stream.next();
      return "punctuation";
    },
  };
}

const JAVA = words([
  "abstract", "assert", "boolean", "break", "byte", "case", "catch", "char", "class", "const", "continue",
  "default", "do", "double", "else", "enum", "extends", "final", "finally", "float", "for", "goto", "if",
  "implements", "import", "instanceof", "int", "interface", "long", "native", "new", "package", "private",
  "protected", "public", "return", "short", "static", "strictfp", "super", "switch", "synchronized", "this",
  "throw", "throws", "transient", "try", "void", "volatile", "while", "true", "false", "null", "var", "yield",
  "record", "sealed", "permits",
]);

const CSHARP = words([
  "abstract", "as", "base", "bool", "break", "byte", "case", "catch", "char", "checked", "class", "const",
  "continue", "decimal", "default", "delegate", "do", "double", "else", "enum", "event", "explicit", "extern",
  "false", "finally", "fixed", "float", "for", "foreach", "goto", "if", "implicit", "in", "int", "interface",
  "internal", "is", "lock", "long", "namespace", "new", "null", "object", "operator", "out", "override",
  "params", "private", "protected", "public", "readonly", "ref", "return", "sbyte", "sealed", "short",
  "sizeof", "stackalloc", "static", "string", "struct", "switch", "this", "throw", "true", "try", "typeof",
  "uint", "ulong", "unchecked", "unsafe", "ushort", "using", "virtual", "void", "volatile", "while",
]);

const KOTLIN = words([
  "as", "break", "class", "continue", "do", "else", "false", "for", "fun", "if", "in", "interface", "is",
  "null", "object", "package", "return", "super", "this", "throw", "true", "try", "typealias", "typeof",
  "val", "var", "when", "while", "by", "catch", "constructor", "delegate", "dynamic", "field", "file",
  "finally", "get", "import", "init", "param", "property", "receiver", "set", "setparam", "where",
  "actual", "abstract", "annotation", "companion", "const", "crossinline", "data", "enum", "expect",
  "external", "final", "infix", "inline", "inner", "internal", "lateinit", "noinline", "open", "operator",
  "out", "override", "private", "protected", "public", "reified", "sealed", "suspend", "tailrec", "vararg",
]);

export const javaTokenizer = braceTokenizer("java", JAVA, false);
export const csharpTokenizer = braceTokenizer("csharp", CSHARP, true);
export const kotlinTokenizer = braceTokenizer("kotlin", KOTLIN, false);

const RUBY = words([
  "alias", "and", "begin", "break", "case", "class", "def", "defined?", "do", "else", "elsif", "end",
  "ensure", "false", "for", "if", "in", "module", "next", "nil", "not", "or", "redo", "rescue", "retry",
  "return", "self", "super", "then", "true", "undef", "unless", "until", "when", "while", "yield",
]);

export const rubyTokenizer: Tokenizer = {
  name: "ruby",
  behavior: {
    comments: { line: "#" },
    brackets: PAIRS,
    indent: { increase: /\b(?:do|then|\{)\s*$/, decrease: /^\s*(?:end|elsif|else|rescue|ensure|\})/ },
    folding: { offSide: true },
    triggerCharacters: [".", ":"],
  },
  startState: () => ({ string: "" }),
  token(stream, state) {
    if (finishString(stream, state)) return "string";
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
    if (stream.match(/^:[A-Za-z_]\w*/)) return "atom";
    if (stream.match(/^[@$][A-Za-z_]\w*/)) return "variableName";
    if (stream.match(/^\d+(?:\.\d+)?/)) return "number";
    if (stream.match(/^[A-Za-z_]\w*[!?]?/)) return RUBY.has(stream.current()) ? "keyword" : "variableName";
    stream.next();
    return "punctuation";
  },
};

const LUA = words([
  "and", "break", "do", "else", "elseif", "end", "false", "for", "function", "goto", "if", "in", "local",
  "nil", "not", "or", "repeat", "return", "then", "true", "until", "while",
]);

export const luaTokenizer: Tokenizer = {
  name: "lua",
  behavior: {
    comments: { line: "--", block: ["--[[", "]]"] },
    brackets: PAIRS,
    indent: { increase: /\b(?:then|do|function|repeat)(?:\s|$)/, decrease: /^\s*(?:end|until|else|elseif)\b/ },
    folding: { offSide: true },
    triggerCharacters: ["."],
  },
  startState: () => ({ string: "", long: false }),
  token(stream, state) {
    if (state.long) {
      if (stream.match("]]")) state.long = false;
      else stream.skipToEnd();
      return "comment";
    }
    if (finishString(stream, state)) return "string";
    if (stream.eatSpace()) return null;
    if (stream.match("--[[")) {
      state.long = true;
      return "comment";
    }
    if (stream.match("--")) {
      stream.skipToEnd();
      return "comment";
    }
    const quote = stream.peek();
    if (quote === '"' || quote === "'") {
      state.string = stream.next() ?? "";
      return "string";
    }
    if (stream.match(/^\d+(?:\.\d+)?/)) return "number";
    if (stream.match(/^[A-Za-z_]\w*/)) return LUA.has(stream.current()) ? "keyword" : "variableName";
    stream.next();
    return "punctuation";
  },
};

const SQL = words([
  "select", "from", "where", "and", "or", "not", "insert", "into", "values", "update", "set", "delete",
  "create", "table", "drop", "alter", "join", "left", "right", "inner", "outer", "on", "as", "group", "by",
  "order", "having", "limit", "offset", "union", "all", "distinct", "case", "when", "then", "else", "end",
  "null", "is", "in", "like", "between", "primary", "key", "foreign", "references", "index", "view",
  "begin", "commit", "rollback", "with", "true", "false",
]);

export const sqlTokenizer: Tokenizer = {
  name: "sql",
  behavior: {
    comments: { line: "--", block: ["/*", "*/"] },
    brackets: PAIRS,
    indent: { increase: /\(\s*$/, decrease: /^\s*\)/ },
    folding: { offSide: true },
    triggerCharacters: ["."],
  },
  startState: () => ({ string: "", block: false }),
  token(stream, state) {
    if (finishBlock(stream, state)) return "comment";
    if (finishString(stream, state)) return "string";
    if (stream.eatSpace()) return null;
    if (stream.match("--")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match("/*")) {
      state.block = true;
      return "comment";
    }
    const quote = stream.peek();
    if (quote === "'" || quote === '"') {
      state.string = stream.next() ?? "";
      return "string";
    }
    if (stream.match(/^\d+(?:\.\d+)?/)) return "number";
    if (stream.match(/^[A-Za-z_]\w*/)) return SQL.has(stream.current().toLowerCase()) ? "keyword" : "variableName";
    stream.next();
    return "punctuation";
  },
};

export const yamlTokenizer: Tokenizer = {
  name: "yaml",
  behavior: hashBehavior(/:\s*$/, /^\s*-\s+/),
  startState: () => ({ string: "" }),
  token(stream, state) {
    if (finishString(stream, state)) return "string";
    if (stream.eatSpace()) return null;
    if (stream.match("#")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match("---") || stream.match("...")) return "meta";
    const quote = stream.peek();
    if (quote === '"' || quote === "'") {
      state.string = stream.next() ?? "";
      return "string";
    }
    if (stream.match(/^(?:true|false|null|yes|no)\b/)) return "atom";
    if (stream.match(/^-?\d+(?:\.\d+)?\b/)) return "number";
    if (stream.match(/^[A-Za-z_][\w.-]*(?=\s*:)/)) return "propertyName";
    if (stream.match(":")) return "punctuation";
    stream.next();
    return null;
  },
};

export const tomlTokenizer: Tokenizer = {
  name: "toml",
  behavior: hashBehavior(),
  startState: () => ({ string: "" }),
  token(stream, state) {
    if (finishString(stream, state)) return "string";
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
    if (stream.match(/^\[{1,2}/) || stream.match(/^\]{1,2}/)) return "meta";
    if (stream.match(/^(?:true|false)\b/)) return "atom";
    if (stream.match(/^-?\d+(?:\.\d+)?\b/)) return "number";
    if (stream.match(/^[A-Za-z0-9_-]+(?=\s*=)/)) return "propertyName";
    stream.next();
    return "punctuation";
  },
};

const POWERSHELL = words([
  "begin", "break", "catch", "class", "continue", "data", "define", "do", "dynamicparam", "else", "elseif",
  "end", "exit", "filter", "finally", "for", "foreach", "from", "function", "if", "in", "param", "process",
  "return", "switch", "throw", "trap", "try", "until", "using", "var", "while", "workflow",
]);

export const powershellTokenizer: Tokenizer = {
  name: "powershell",
  behavior: {
    comments: { line: "#", block: ["<#", "#>"] },
    brackets: PAIRS,
    indent: { increase: /\{\s*$/, decrease: /^\s*\}/ },
    folding: { offSide: true },
    triggerCharacters: ["-", "."],
  },
  startState: () => ({ string: "", block: false }),
  token(stream, state) {
    if (state.block) {
      if (stream.match("#>")) state.block = false;
      else stream.skipToEnd();
      return "comment";
    }
    if (finishString(stream, state)) return "string";
    if (stream.eatSpace()) return null;
    if (stream.match("<#")) {
      state.block = true;
      return "comment";
    }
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
    if (stream.match(/^[A-Za-z][\w-]*/)) return POWERSHELL.has(stream.current().toLowerCase()) ? "keyword" : "variableName";
    stream.next();
    return "punctuation";
  },
};

function hashBehavior(increase?: RegExp, decrease?: RegExp): LanguageBehavior {
  return {
    comments: { line: "#" },
    brackets: PAIRS,
    indent: increase ? { increase, decrease } : undefined,
    folding: { offSide: true },
    triggerCharacters: [],
  };
}

function finishBlock(stream: StringStream, state: TokenState) {
  if (!state.block) return false;
  while (!stream.eol() && !stream.match("*/")) stream.next();
  if (stream.current().endsWith("*/")) state.block = false;
  return true;
}

function finishString(stream: StringStream, state: TokenState) {
  if (!state.string) return false;
  const quote = String(state.string);
  while (!stream.eol()) {
    if (quote === '"' && stream.match("\\")) stream.next();
    else if (stream.match(quote)) {
      state.string = "";
      break;
    } else stream.next();
  }
  return true;
}
