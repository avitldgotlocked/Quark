import type { Tokenizer } from "$lib/engine/stream";
import { tokenizerFor } from "$lib/engine/languages";
import { formatWithPrettier } from "./format";
import type { EditorExtension, FormatterContribution, LanguageContribution } from "./registry";

const LANGUAGES: { id: string; name: string; extensions: string[]; filenames?: string[] }[] = [
  { id: "javascript", name: "JavaScript", extensions: ["js", "mjs", "cjs"] },
  { id: "jsx", name: "JavaScript JSX", extensions: ["jsx"] },
  { id: "typescript", name: "TypeScript", extensions: ["ts", "mts", "cts"] },
  { id: "tsx", name: "TypeScript JSX", extensions: ["tsx"] },
  { id: "json", name: "JSON", extensions: ["json"] },
  { id: "html", name: "HTML", extensions: ["html", "htm"] },
  { id: "css", name: "CSS", extensions: ["css"] },
  { id: "markdown", name: "Markdown", extensions: ["md", "markdown"] },
  { id: "rust", name: "Rust", extensions: ["rs"] },
  { id: "python", name: "Python", extensions: ["py"] },
  { id: "c", name: "C", extensions: ["c", "h"] },
  { id: "cpp", name: "C++", extensions: ["cpp", "cc", "cxx", "hpp", "hh", "hxx"] },
  { id: "csharp", name: "C#", extensions: ["cs"] },
  { id: "java", name: "Java", extensions: ["java"] },
  { id: "kotlin", name: "Kotlin", extensions: ["kt", "kts"] },
  { id: "scala", name: "Scala", extensions: ["scala"] },
  { id: "dart", name: "Dart", extensions: ["dart"] },
  { id: "objectivec", name: "Objective-C", extensions: ["m"] },
  { id: "objectivecpp", name: "Objective-C++", extensions: ["mm"] },
  { id: "go", name: "Go", extensions: ["go"] },
  { id: "ruby", name: "Ruby", extensions: ["rb"] },
  { id: "php", name: "PHP", extensions: ["php"] },
  { id: "shell", name: "Shell", extensions: ["sh", "bash", "zsh"] },
  { id: "powershell", name: "PowerShell", extensions: ["ps1", "psm1"] },
  { id: "sql", name: "SQL", extensions: ["sql"] },
  { id: "xml", name: "XML", extensions: ["xml"] },
  { id: "yaml", name: "YAML", extensions: ["yml", "yaml"] },
  { id: "toml", name: "TOML", extensions: ["toml"] },
  { id: "lua", name: "Lua", extensions: ["lua"] },
  { id: "swift", name: "Swift", extensions: ["swift"] },
  { id: "haskell", name: "Haskell", extensions: ["hs", "lhs"] },
  { id: "clojure", name: "Clojure", extensions: ["clj", "cljs", "cljc"] },
  { id: "elm", name: "Elm", extensions: ["elm"] },
  { id: "erlang", name: "Erlang", extensions: ["erl", "hrl"] },
  { id: "julia", name: "Julia", extensions: ["jl"] },
  { id: "perl", name: "Perl", extensions: ["pl", "pm"] },
  { id: "r", name: "R", extensions: ["r"] },
  { id: "cmake", name: "CMake", extensions: ["cmake"], filenames: ["CMakeLists.txt"] },
  { id: "docker", name: "Dockerfile", extensions: ["dockerfile"], filenames: ["Dockerfile", "Containerfile"] },
  { id: "ini", name: "INI", extensions: ["ini", "cfg", "conf", "properties"] },
  { id: "diff", name: "Diff", extensions: ["diff", "patch"] },
  { id: "protobuf", name: "Protobuf", extensions: ["proto"] },
  { id: "vb", name: "Visual Basic", extensions: ["vb"] },
  { id: "fortran", name: "Fortran", extensions: ["f", "for", "f90", "f95"] },
  { id: "groovy", name: "Groovy", extensions: ["groovy", "gradle"] },
  { id: "pascal", name: "Pascal", extensions: ["pas"] },
  { id: "nginx", name: "Nginx", extensions: [], filenames: ["nginx.conf"] },
  { id: "sass", name: "Sass", extensions: ["sass", "scss"] },
  { id: "stylus", name: "Stylus", extensions: ["styl"] },
];

function contribution(language: (typeof LANGUAGES)[number]): LanguageContribution {
  return { ...language, tokenizer: tokenizerFor(language.id) };
}

export function bundledLanguage(name: string): { name: string; tokenizer: Tokenizer | null } | null {
  const language = LANGUAGES.find((item) => item.id === name);
  if (!language) return null;
  return { name: language.name, tokenizer: tokenizerFor(language.id) };
}

function prettierFormatter(languageId: string): FormatterContribution {
  return {
    languageId,
    format: (source) => formatWithPrettier(languageId, source),
  };
}

export function builtinExtension(formatRust: (source: string) => Promise<string>): EditorExtension {
  return {
    id: "builtin",
    languages: LANGUAGES.map(contribution),
    formatters: [
      prettierFormatter("javascript"),
      prettierFormatter("jsx"),
      prettierFormatter("typescript"),
      prettierFormatter("tsx"),
      prettierFormatter("json"),
      prettierFormatter("html"),
      prettierFormatter("css"),
      prettierFormatter("markdown"),
      { languageId: "rust", format: formatRust },
    ],
  };
}
