import type { Extension } from "@codemirror/state";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { php } from "@codemirror/lang-php";
import { rust } from "@codemirror/lang-rust";
import { StreamLanguage } from "@codemirror/language";
import { c, cpp, csharp, dart, java, kotlin, objectiveC, objectiveCpp, scala } from "@codemirror/legacy-modes/mode/clike";
import { clojure } from "@codemirror/legacy-modes/mode/clojure";
import { cmake } from "@codemirror/legacy-modes/mode/cmake";
import { diff } from "@codemirror/legacy-modes/mode/diff";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { elm } from "@codemirror/legacy-modes/mode/elm";
import { erlang } from "@codemirror/legacy-modes/mode/erlang";
import { fortran } from "@codemirror/legacy-modes/mode/fortran";
import { go } from "@codemirror/legacy-modes/mode/go";
import { groovy } from "@codemirror/legacy-modes/mode/groovy";
import { haskell } from "@codemirror/legacy-modes/mode/haskell";
import { julia } from "@codemirror/legacy-modes/mode/julia";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { nginx } from "@codemirror/legacy-modes/mode/nginx";
import { pascal } from "@codemirror/legacy-modes/mode/pascal";
import { perl } from "@codemirror/legacy-modes/mode/perl";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { protobuf } from "@codemirror/legacy-modes/mode/protobuf";
import { r } from "@codemirror/legacy-modes/mode/r";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { sass } from "@codemirror/legacy-modes/mode/sass";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { standardSQL } from "@codemirror/legacy-modes/mode/sql";
import { stylus } from "@codemirror/legacy-modes/mode/stylus";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { vb } from "@codemirror/legacy-modes/mode/vb";
import { xml } from "@codemirror/legacy-modes/mode/xml";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";
import { formatWithPrettier } from "./format";
import type { EditorExtension, FormatterContribution, LanguageContribution } from "./registry";

function prettierFormatter(languageId: string): FormatterContribution {
  return {
    languageId,
    format: (source) => formatWithPrettier(languageId, source),
  };
}

function legacy(parser: Parameters<typeof StreamLanguage.define>[0]): () => Extension {
  return () => StreamLanguage.define(parser);
}

const bundled = new Map<string, { name: string; load: () => Extension }>([
  ["javascript", { name: "JavaScript", load: () => javascript() }],
  ["typescript", { name: "TypeScript", load: () => javascript({ typescript: true }) }],
  ["json", { name: "JSON", load: () => json() }],
  ["html", { name: "HTML", load: () => html() }],
  ["css", { name: "CSS", load: () => css() }],
  ["markdown", { name: "Markdown", load: () => markdown() }],
  ["rust", { name: "Rust", load: () => rust() }],
  ["python", { name: "Python", load: () => python() }],
  ["c", { name: "C", load: legacy(c) }],
  ["cpp", { name: "C++", load: legacy(cpp) }],
  ["csharp", { name: "C#", load: legacy(csharp) }],
  ["java", { name: "Java", load: legacy(java) }],
  ["kotlin", { name: "Kotlin", load: legacy(kotlin) }],
  ["scala", { name: "Scala", load: legacy(scala) }],
  ["dart", { name: "Dart", load: legacy(dart) }],
  ["objectivec", { name: "Objective-C", load: legacy(objectiveC) }],
  ["objectivecpp", { name: "Objective-C++", load: legacy(objectiveCpp) }],
  ["go", { name: "Go", load: legacy(go) }],
  ["ruby", { name: "Ruby", load: legacy(ruby) }],
  ["php", { name: "PHP", load: () => php() }],
  ["shell", { name: "Shell", load: legacy(shell) }],
  ["powershell", { name: "PowerShell", load: legacy(powerShell) }],
  ["sql", { name: "SQL", load: legacy(standardSQL) }],
  ["xml", { name: "XML", load: legacy(xml) }],
  ["yaml", { name: "YAML", load: legacy(yaml) }],
  ["toml", { name: "TOML", load: legacy(toml) }],
  ["lua", { name: "Lua", load: legacy(lua) }],
  ["swift", { name: "Swift", load: legacy(swift) }],
  ["haskell", { name: "Haskell", load: legacy(haskell) }],
  ["clojure", { name: "Clojure", load: legacy(clojure) }],
  ["elm", { name: "Elm", load: legacy(elm) }],
  ["erlang", { name: "Erlang", load: legacy(erlang) }],
  ["julia", { name: "Julia", load: legacy(julia) }],
  ["perl", { name: "Perl", load: legacy(perl) }],
  ["r", { name: "R", load: legacy(r) }],
  ["cmake", { name: "CMake", load: legacy(cmake) }],
  ["docker", { name: "Dockerfile", load: legacy(dockerFile) }],
  ["ini", { name: "INI", load: legacy(properties) }],
  ["diff", { name: "Diff", load: legacy(diff) }],
  ["protobuf", { name: "Protobuf", load: legacy(protobuf) }],
  ["vb", { name: "Visual Basic", load: legacy(vb) }],
  ["fortran", { name: "Fortran", load: legacy(fortran) }],
  ["groovy", { name: "Groovy", load: legacy(groovy) }],
  ["pascal", { name: "Pascal", load: legacy(pascal) }],
  ["nginx", { name: "Nginx", load: legacy(nginx) }],
  ["sass", { name: "Sass", load: legacy(sass) }],
  ["stylus", { name: "Stylus", load: legacy(stylus) }],
]);

export function bundledLanguage(name: string): { name: string; load: () => Extension } | null {
  return bundled.get(name) ?? null;
}

function fromBundled(
  id: string,
  extensions: string[],
  filenames: string[] = [],
): LanguageContribution {
  const language = bundled.get(id);
  if (!language) throw new Error(`missing bundled language ${id}`);
  return { id, name: language.name, extensions, filenames, load: language.load };
}

export function builtinExtension(
  formatRust: (source: string) => Promise<string>,
): EditorExtension {
  return {
    id: "builtin",
    languages: [
      {
        id: "javascript",
        name: "JavaScript",
        extensions: ["js", "mjs", "cjs"],
        load: () => javascript(),
      },
      {
        id: "jsx",
        name: "JavaScript JSX",
        extensions: ["jsx"],
        load: () => javascript({ jsx: true }),
      },
      {
        id: "typescript",
        name: "TypeScript",
        extensions: ["ts", "mts", "cts"],
        load: () => javascript({ typescript: true }),
      },
      {
        id: "tsx",
        name: "TypeScript JSX",
        extensions: ["tsx"],
        load: () => javascript({ jsx: true, typescript: true }),
      },
      { id: "json", name: "JSON", extensions: ["json"], load: () => json() },
      { id: "html", name: "HTML", extensions: ["html", "htm"], load: () => html() },
      { id: "css", name: "CSS", extensions: ["css"], load: () => css() },
      {
        id: "markdown",
        name: "Markdown",
        extensions: ["md", "markdown"],
        load: () => markdown(),
      },
      { id: "rust", name: "Rust", extensions: ["rs"], load: () => rust() },
      { id: "python", name: "Python", extensions: ["py"], load: () => python() },
      fromBundled("c", ["c", "h"]),
      fromBundled("cpp", ["cpp", "cc", "cxx", "hpp", "hh", "hxx"]),
      fromBundled("csharp", ["cs"]),
      fromBundled("java", ["java"]),
      fromBundled("kotlin", ["kt", "kts"]),
      fromBundled("scala", ["scala"]),
      fromBundled("dart", ["dart"]),
      fromBundled("objectivec", ["m"]),
      fromBundled("objectivecpp", ["mm"]),
      fromBundled("go", ["go"]),
      fromBundled("ruby", ["rb"]),
      fromBundled("php", ["php"]),
      fromBundled("shell", ["sh", "bash", "zsh"]),
      fromBundled("powershell", ["ps1", "psm1"]),
      fromBundled("sql", ["sql"]),
      fromBundled("xml", ["xml"]),
      fromBundled("yaml", ["yml", "yaml"]),
      fromBundled("toml", ["toml"]),
      fromBundled("lua", ["lua"]),
      fromBundled("swift", ["swift"]),
      fromBundled("haskell", ["hs", "lhs"]),
      fromBundled("clojure", ["clj", "cljs", "cljc"]),
      fromBundled("elm", ["elm"]),
      fromBundled("erlang", ["erl", "hrl"]),
      fromBundled("julia", ["jl"]),
      fromBundled("perl", ["pl", "pm"]),
      fromBundled("r", ["r"]),
      fromBundled("cmake", ["cmake"], ["CMakeLists.txt"]),
      fromBundled("docker", ["dockerfile"], ["Dockerfile", "Containerfile"]),
      fromBundled("ini", ["ini", "cfg", "conf", "properties"]),
      fromBundled("diff", ["diff", "patch"]),
      fromBundled("protobuf", ["proto"]),
      fromBundled("vb", ["vb"]),
      fromBundled("fortran", ["f", "for", "f90", "f95"]),
      fromBundled("groovy", ["groovy", "gradle"]),
      fromBundled("pascal", ["pas"]),
      fromBundled("nginx", [], ["nginx.conf"]),
      fromBundled("sass", ["sass", "scss"]),
      fromBundled("stylus", ["styl"]),
    ],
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
