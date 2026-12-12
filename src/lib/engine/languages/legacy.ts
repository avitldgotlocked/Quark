import type { LanguageBehavior, StringStream, TokenState, Tokenizer } from "../stream";
import { cLike, cssBehavior, htmlBehavior } from "./behavior";
import { cssTokenizer, htmlTokenizer } from "./web";

const PAIRS: [string, string][] = [
  ["(", ")"],
  ["[", "]"],
  ["{", "}"],
  ['"', '"'],
  ["'", "'"],
];

type KeywordOptions = {
  name: string;
  keywords: string[];
  caseFold?: boolean;
  lineComments?: string[];
  blocks?: [string, string][];
  hashMeta?: boolean;
  quotes?: string[];
  ident?: RegExp;
  sigil?: RegExp;
  atKeywords?: boolean;
  commentWords?: string[];
  behavior: LanguageBehavior;
};

function words(list: string[]) {
  return list;
}

function keywordTokenizer(options: KeywordOptions): Tokenizer {
  const folded = options.caseFold === true;
  const keywords = new Set(folded ? options.keywords.map((word) => word.toLowerCase()) : options.keywords);
  const commentWords = new Set((options.commentWords ?? []).map((word) => (folded ? word.toLowerCase() : word)));
  const quotes = options.quotes ?? ['"', "'"];
  const blocks = [...(options.blocks ?? [])].sort((left, right) => right[0].length - left[0].length);
  const lines = [...(options.lineComments ?? [])].sort((left, right) => right.length - left.length);
  return {
    name: options.name,
    behavior: options.behavior,
    startState: () => ({ string: "", closer: "" }),
    token(stream, state) {
      if (state.closer) return finishCloser(stream, state);
      if (finishString(stream, state)) return "string";
      if (stream.eatSpace()) return null;
      for (const [open, close] of blocks) {
        if (stream.match(open)) {
          state.closer = close;
          return "comment";
        }
      }
      for (const line of lines) {
        if (stream.match(line)) {
          stream.skipToEnd();
          return "comment";
        }
      }
      if (options.hashMeta && stream.peek() === "#") {
        stream.skipToEnd();
        return "meta";
      }
      const quote = stream.peek();
      if (quote && quotes.includes(quote)) {
        state.string = stream.next() ?? "";
        return "string";
      }
      if (stream.match(/^(?:0[xX][\da-fA-F]+|\d+(?:\.\d+)?)/)) return "number";
      if (options.sigil && stream.match(options.sigil)) return "variableName";
      if (options.atKeywords && stream.match(/^@[A-Za-z_]\w*/)) {
        const word = folded ? stream.current().toLowerCase() : stream.current();
        return keywords.has(word) || keywords.has(word.slice(1)) ? "keyword" : "attribute";
      }
      if (stream.match(/^:[A-Za-z_?*!+-][\w?*!+-]*/)) return "atom";
      if (stream.match(options.ident ?? /^[A-Za-z_]\w*/)) {
        const raw = stream.current();
        const word = folded ? raw.toLowerCase() : raw;
        if (commentWords.has(word)) {
          stream.skipToEnd();
          return "comment";
        }
        return keywords.has(word) ? "keyword" : "variableName";
      }
      stream.next();
      return "punctuation";
    },
  };
}

const BRACE = cLike();
const HASH = {
  comments: { line: "#" },
  brackets: PAIRS,
  folding: { offSide: true },
  triggerCharacters: ["."],
} satisfies LanguageBehavior;

const C_WORDS = words([
  "auto", "break", "case", "char", "const", "continue", "default", "do", "double", "else", "enum", "extern",
  "float", "for", "goto", "if", "inline", "int", "long", "register", "return", "short", "signed", "sizeof",
  "static", "struct", "switch", "typedef", "union", "unsigned", "void", "volatile", "while", "bool", "true",
  "false", "NULL",
]);

const CPP_WORDS = words([
  ...C_WORDS, "class", "namespace", "template", "typename", "public", "private", "protected", "virtual",
  "using", "new", "delete", "try", "catch", "throw", "this", "nullptr", "operator", "friend", "explicit",
  "override", "final", "constexpr", "concept", "requires", "co_await", "co_return", "co_yield",
]);

const OBJC = words([
  ...C_WORDS, "@interface", "@implementation", "@end", "@property", "@synthesize", "@dynamic", "@class",
  "@protocol", "@selector", "@encode", "@try", "@catch", "@finally", "@throw", "@synchronized",
  "@autoreleasepool", "@public", "@private", "@protected", "@package", "id", "nil", "YES", "NO", "self",
  "super", "instancetype", "in", "out", "inout", "bycopy", "byref", "oneway",
]);

export const scalaTokenizer = keywordTokenizer({
  name: "scala",
  keywords: words([
    "abstract", "case", "catch", "class", "def", "do", "else", "extends", "false", "final", "finally", "for",
    "if", "implicit", "import", "lazy", "match", "new", "null", "object", "override", "package", "private",
    "protected", "return", "sealed", "super", "this", "throw", "trait", "true", "try", "type", "val", "var",
    "while", "with", "yield", "forSome",
  ]),
  lineComments: ["//"],
  blocks: [["/*", "*/"]],
  atKeywords: true,
  behavior: BRACE,
});

export const dartTokenizer = keywordTokenizer({
  name: "dart",
  keywords: words([
    "abstract", "as", "assert", "async", "await", "break", "case", "catch", "class", "const", "continue",
    "covariant", "default", "deferred", "do", "dynamic", "else", "enum", "export", "extends", "extension",
    "external", "factory", "false", "final", "finally", "for", "get", "hide", "if", "implements", "import",
    "in", "interface", "is", "late", "library", "mixin", "new", "null", "on", "operator", "part", "required",
    "rethrow", "return", "set", "show", "static", "super", "switch", "sync", "this", "throw", "true", "try",
    "typedef", "var", "void", "while", "with", "yield",
  ]),
  lineComments: ["//"],
  blocks: [["/*", "*/"]],
  atKeywords: true,
  behavior: BRACE,
});

export const objectivecTokenizer = keywordTokenizer({
  name: "objectivec",
  keywords: OBJC,
  lineComments: ["//"],
  blocks: [["/*", "*/"]],
  hashMeta: true,
  atKeywords: true,
  behavior: BRACE,
});

export const objectivecppTokenizer = keywordTokenizer({
  name: "objectivecpp",
  keywords: [...OBJC, ...CPP_WORDS],
  lineComments: ["//"],
  blocks: [["/*", "*/"]],
  hashMeta: true,
  atKeywords: true,
  behavior: BRACE,
});

export const swiftTokenizer = keywordTokenizer({
  name: "swift",
  keywords: words([
    "associatedtype", "class", "deinit", "enum", "extension", "func", "import", "init", "inout", "internal",
    "let", "operator", "private", "protocol", "public", "rethrows", "static", "struct", "subscript",
    "typealias", "var", "break", "case", "continue", "default", "defer", "do", "else", "fallthrough", "for",
    "guard", "if", "in", "repeat", "return", "switch", "where", "while", "as", "catch", "false", "is", "nil",
    "super", "self", "throw", "throws", "true", "try", "Any", "Self",
  ]),
  lineComments: ["//"],
  blocks: [["/*", "*/"]],
  atKeywords: true,
  behavior: BRACE,
});

export const groovyTokenizer = keywordTokenizer({
  name: "groovy",
  keywords: words([
    "abstract", "as", "assert", "boolean", "break", "byte", "case", "catch", "char", "class", "const",
    "continue", "def", "default", "do", "double", "else", "enum", "extends", "false", "final", "finally",
    "float", "for", "goto", "if", "implements", "import", "in", "instanceof", "int", "interface", "long",
    "native", "new", "null", "package", "private", "protected", "public", "return", "short", "static",
    "super", "switch", "synchronized", "this", "throw", "throws", "trait", "true", "try", "void", "volatile",
    "while",
  ]),
  lineComments: ["//"],
  blocks: [["/*", "*/"]],
  behavior: BRACE,
});

export const xmlTokenizer: Tokenizer = {
  ...htmlTokenizer,
  name: "xml",
  behavior: htmlBehavior(),
};

function styleSheet(name: string): Tokenizer {
  return {
    name,
    behavior: { ...cssBehavior(), comments: { line: "//", block: ["/*", "*/"] } },
    startState: () => cssTokenizer.startState?.() ?? {},
    token(stream, state) {
      if (!state.block && !state.string && stream.match("//")) {
        stream.skipToEnd();
        return "comment";
      }
      return cssTokenizer.token(stream, state);
    },
  };
}

export const sassTokenizer = styleSheet("sass");
export const stylusTokenizer = styleSheet("stylus");

export const haskellTokenizer = keywordTokenizer({
  name: "haskell",
  keywords: words([
    "case", "class", "data", "default", "deriving", "do", "else", "forall", "foreign", "hiding", "if",
    "import", "in", "infix", "infixl", "infixr", "instance", "let", "module", "newtype", "of", "qualified",
    "then", "type", "where",
  ]),
  lineComments: ["--"],
  blocks: [["{-", "-}"]],
  ident: /^[A-Za-z][\w']*/,
  behavior: {
    comments: { line: "--", block: ["{-", "-}"] },
    brackets: PAIRS,
    indent: { increase: /\b(?:do|where|let|of)\s*$/, decrease: /^\s*(?:where|in)\b/ },
    folding: { offSide: true },
    triggerCharacters: ["."],
  },
});

export const clojureTokenizer = keywordTokenizer({
  name: "clojure",
  keywords: words([
    "def", "defn", "defmacro", "defmulti", "defmethod", "let", "if", "when", "cond", "fn", "loop", "recur",
    "do", "ns", "require", "quote", "and", "or", "not", "true", "false", "nil", "case", "try", "catch",
    "finally", "throw", "for", "doseq", "dotimes",
  ]),
  lineComments: [";"],
  quotes: ['"'],
  ident: /^[A-Za-z_*?!+-][\w*?!+-]*/,
  behavior: {
    comments: { line: ";" },
    brackets: PAIRS,
    indent: { increase: /\(\s*$/, decrease: /^\s*\)/ },
    folding: { offSide: true },
    triggerCharacters: ["."],
  },
});

export const elmTokenizer = keywordTokenizer({
  name: "elm",
  keywords: words([
    "if", "then", "else", "case", "of", "let", "in", "type", "alias", "module", "import", "exposing", "as",
    "port", "where",
  ]),
  lineComments: ["--"],
  blocks: [["{-", "-}"]],
  behavior: {
    comments: { line: "--", block: ["{-", "-}"] },
    brackets: PAIRS,
    indent: { increase: /\b(?:of|let|=)\s*$/, decrease: /^\s*in\b/ },
    folding: { offSide: true },
    triggerCharacters: ["."],
  },
});

export const erlangTokenizer = keywordTokenizer({
  name: "erlang",
  keywords: words([
    "after", "and", "andalso", "band", "begin", "bnot", "bor", "bsl", "bsr", "bxor", "case", "catch", "cond",
    "div", "end", "fun", "if", "let", "not", "of", "or", "orelse", "query", "receive", "rem", "try", "when",
    "xor",
  ]),
  lineComments: ["%"],
  behavior: {
    comments: { line: "%" },
    brackets: PAIRS,
    indent: { increase: /\b(?:case|if|fun|receive|try|begin)\b/, decrease: /^\s*end\b/ },
    folding: { offSide: true },
    triggerCharacters: [":"],
  },
});

export const juliaTokenizer = keywordTokenizer({
  name: "julia",
  keywords: words([
    "abstract", "baremodule", "begin", "break", "catch", "const", "continue", "do", "else", "elseif", "end",
    "export", "false", "finally", "for", "function", "global", "if", "import", "let", "local", "macro",
    "module", "quote", "return", "struct", "true", "try", "using", "while",
  ]),
  lineComments: ["#"],
  blocks: [["#=", "=#"]],
  behavior: {
    comments: { line: "#", block: ["#=", "=#"] },
    brackets: PAIRS,
    indent: { increase: /\b(?:function|if|for|while|begin|let|struct|macro|do)\b/, decrease: /^\s*end\b/ },
    folding: { offSide: true },
    triggerCharacters: ["."],
  },
});

export const perlTokenizer = keywordTokenizer({
  name: "perl",
  keywords: words([
    "if", "else", "elsif", "unless", "while", "until", "for", "foreach", "do", "sub", "my", "our", "local",
    "return", "package", "use", "require", "next", "last", "redo", "given", "when", "default", "and", "or",
    "not", "undef",
  ]),
  lineComments: ["#"],
  sigil: /^[$@%][A-Za-z_]\w*/,
  behavior: { ...HASH, comments: { line: "#" }, indent: { increase: /[{(]\s*$/, decrease: /^\s*[})]/ } },
});

export const rTokenizer = keywordTokenizer({
  name: "r",
  keywords: words([
    "if", "else", "repeat", "while", "function", "for", "in", "next", "break", "TRUE", "FALSE", "NULL",
    "Inf", "NA", "NaN", "NA_integer_", "NA_real_", "NA_complex_", "NA_character_",
  ]),
  lineComments: ["#"],
  ident: /^[A-Za-z.][\w.]*/,
  behavior: { ...HASH, indent: { increase: /[{(]\s*$/, decrease: /^\s*[})]/ } },
});

export const cmakeTokenizer = keywordTokenizer({
  name: "cmake",
  caseFold: true,
  keywords: words([
    "if", "else", "elseif", "endif", "foreach", "endforeach", "while", "endwhile", "function", "endfunction",
    "macro", "endmacro", "set", "cmake_minimum_required", "project", "add_executable", "add_library",
    "target_link_libraries", "include", "find_package", "option", "message", "return", "break", "continue",
  ]),
  lineComments: ["#"],
  blocks: [["#[[", "]]"]],
  sigil: /^\$\{[^}]+\}/,
  behavior: {
    comments: { line: "#" },
    brackets: PAIRS,
    indent: { increase: /\b(?:if|foreach|while|function|macro)\s*\(/i, decrease: /^\s*end(?:if|foreach|while|function|macro)\b/i },
    folding: { offSide: true },
    triggerCharacters: ["$"],
  },
});

export const dockerTokenizer: Tokenizer = {
  name: "docker",
  behavior: HASH,
  startState: () => ({ string: "" }),
  token(stream, state) {
    if (finishString(stream, state)) return "string";
    if (stream.sol()) {
      stream.eatSpace();
      if (stream.match("#")) {
        stream.skipToEnd();
        return "comment";
      }
      if (stream.match(/^[A-Za-z]+/)) {
        const word = stream.current().toLowerCase();
        const instructions = new Set([
          "from", "run", "cmd", "label", "expose", "env", "add", "copy", "entrypoint", "volume", "user",
          "workdir", "arg", "onbuild", "stopsignal", "healthcheck", "shell", "maintainer",
        ]);
        return instructions.has(word) ? "keyword" : "variableName";
      }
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
    if (stream.match(/^\$\{[^}]+\}/) || stream.match(/^\$[A-Za-z_]\w*/)) return "variableName";
    stream.next();
    return null;
  },
};

export const iniTokenizer: Tokenizer = {
  name: "ini",
  behavior: { comments: { line: "#" }, brackets: PAIRS, folding: { offSide: true }, triggerCharacters: [] },
  startState: () => ({ string: "" }),
  token(stream, state) {
    if (finishString(stream, state)) return "string";
    if (stream.eatSpace()) return null;
    if (stream.match("#") || stream.match(";")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match(/^\[[^\]]+\]/)) return "meta";
    const quote = stream.peek();
    if (quote === '"' || quote === "'") {
      state.string = stream.next() ?? "";
      return "string";
    }
    if (stream.match(/^[A-Za-z0-9_.-]+(?=\s*=)/)) return "propertyName";
    if (stream.match(/^-?\d+(?:\.\d+)?\b/)) return "number";
    stream.next();
    return "punctuation";
  },
};

export const diffTokenizer: Tokenizer = {
  name: "diff",
  behavior: { folding: { offSide: true }, triggerCharacters: [] },
  startState: () => ({}),
  token(stream) {
    if (stream.sol()) {
      if (stream.match("diff ") || stream.match("index ") || stream.match("@@") || stream.match("+++") || stream.match("---")) {
        stream.skipToEnd();
        return "meta";
      }
      if (stream.match("+")) {
        stream.skipToEnd();
        return "string";
      }
      if (stream.match("-")) {
        stream.skipToEnd();
        return "attribute";
      }
    }
    stream.skipToEnd();
    return null;
  },
};

export const protobufTokenizer = keywordTokenizer({
  name: "protobuf",
  keywords: words([
    "syntax", "package", "import", "option", "message", "enum", "service", "rpc", "returns", "repeated",
    "optional", "required", "oneof", "map", "reserved", "extend", "extensions", "public", "weak", "stream",
    "true", "false", "double", "float", "int32", "int64", "uint32", "uint64", "sint32", "sint64", "fixed32",
    "fixed64", "sfixed32", "sfixed64", "bool", "string", "bytes",
  ]),
  lineComments: ["//"],
  blocks: [["/*", "*/"]],
  behavior: BRACE,
});

export const vbTokenizer = keywordTokenizer({
  name: "vb",
  caseFold: true,
  keywords: words([
    "dim", "as", "if", "then", "else", "elseif", "end", "function", "sub", "for", "next", "while", "wend",
    "do", "loop", "select", "case", "class", "module", "public", "private", "protected", "friend", "return",
    "new", "nothing", "true", "false", "and", "or", "not", "me", "mybase", "imports", "namespace", "try",
    "catch", "finally", "throw", "with", "using", "get", "set", "property", "integer", "string", "boolean",
    "byval", "byref", "const", "shared", "overrides", "overridable", "mustinherit", "notinheritable",
  ]),
  commentWords: ["rem"],
  lineComments: ["'"],
  behavior: {
    comments: { line: "'" },
    brackets: PAIRS,
    indent: { increase: /\b(?:then|sub|function|class|module|do|for|while|select|try|get|set|property)\b/i, decrease: /^\s*(?:end|next|loop|wend)\b/i },
    folding: { offSide: true },
    triggerCharacters: ["."],
  },
});

export const fortranTokenizer = keywordTokenizer({
  name: "fortran",
  caseFold: true,
  keywords: words([
    "program", "end", "subroutine", "function", "module", "use", "implicit", "none", "integer", "real",
    "character", "logical", "complex", "if", "then", "else", "endif", "do", "enddo", "while", "call",
    "return", "stop", "print", "write", "read", "allocate", "deallocate", "contains", "type", "interface",
    "select", "case", "where", "elsewhere", "forall", "endprogram", "endmodule", "endfunction",
    "endsubroutine", "endinterface", "endtype", "endselect",
  ]),
  lineComments: ["!"],
  behavior: {
    comments: { line: "!" },
    brackets: PAIRS,
    indent: { increase: /\b(?:then|do)\b/i, decrease: /^\s*end/i },
    folding: { offSide: true },
    triggerCharacters: ["%"],
  },
});

export const pascalTokenizer = keywordTokenizer({
  name: "pascal",
  caseFold: true,
  keywords: words([
    "program", "begin", "end", "var", "const", "type", "procedure", "function", "if", "then", "else",
    "while", "do", "for", "to", "downto", "repeat", "until", "case", "of", "record", "array", "string",
    "integer", "boolean", "true", "false", "nil", "and", "or", "not", "div", "mod", "uses", "unit",
    "interface", "implementation", "class", "constructor", "destructor", "property", "private", "public",
    "protected", "virtual", "override", "inherited", "try", "except", "finally", "raise",
  ]),
  lineComments: ["//"],
  blocks: [["(*", "*)"], ["{", "}"]],
  behavior: {
    comments: { line: "//", block: ["{", "}"] },
    brackets: PAIRS,
    indent: { increase: /\bbegin\b/i, decrease: /^\s*end\b/i },
    folding: { offSide: true },
    triggerCharacters: ["."],
  },
});

export const nginxTokenizer = keywordTokenizer({
  name: "nginx",
  caseFold: true,
  keywords: words([
    "server", "location", "http", "events", "upstream", "if", "set", "return", "rewrite", "proxy_pass",
    "listen", "server_name", "root", "index", "include", "deny", "allow", "gzip", "ssl", "error_page",
    "try_files", "worker_processes", "user", "pid", "access_log", "error_log", "on", "off",
  ]),
  lineComments: ["#"],
  sigil: /^\$[A-Za-z_]\w*/,
  behavior: { ...HASH, indent: { increase: /\{\s*$/, decrease: /^\s*\}/ } },
});

function finishCloser(stream: StringStream, state: TokenState) {
  const closer = String(state.closer);
  while (!stream.eol() && !stream.match(closer)) stream.next();
  if (stream.current().endsWith(closer)) state.closer = "";
  return "comment";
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
