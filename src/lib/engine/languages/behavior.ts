import type { LanguageBehavior } from "../stream";

const PAIRS: [string, string][] = [
  ["(", ")"],
  ["[", "]"],
  ["{", "}"],
  ['"', '"'],
  ["'", "'"],
];

export function cLike(overrides: LanguageBehavior = {}): LanguageBehavior {
  return {
    comments: { line: "//", block: ["/*", "*/"] },
    brackets: PAIRS,
    indent: { increase: /[[{(]\s*$/, decrease: /^\s*[}\])]/ },
    folding: {
      offSide: true,
      markers: { start: /^\s*\/\/\s*#region\b/, end: /^\s*\/\/\s*#endregion\b/ },
    },
    triggerCharacters: [".", ":"],
    ...overrides,
  };
}

export function pythonBehavior(): LanguageBehavior {
  return {
    comments: { line: "#" },
    brackets: PAIRS,
    indent: { increase: /:\s*$/, decrease: /^\s*(elif|else|except|finally)\b/ },
    folding: { offSide: true },
    triggerCharacters: ["."],
  };
}

export function htmlBehavior(): LanguageBehavior {
  return {
    comments: { block: ["<!--", "-->"] },
    brackets: PAIRS,
    htmlTags: true,
    indent: { decrease: /^\s*<\/[A-Za-z][\w:-]*>\s*$/ },
    folding: { offSide: true },
    triggerCharacters: ["<"],
  };
}

export function cssBehavior(): LanguageBehavior {
  return {
    comments: { block: ["/*", "*/"] },
    brackets: PAIRS,
    indent: { increase: /\{\s*$/, decrease: /^\s*\}/ },
    folding: { offSide: true },
    triggerCharacters: [":"],
  };
}

export function jsonBehavior(): LanguageBehavior {
  return {
    brackets: PAIRS,
    indent: { increase: /[[{]\s*$/, decrease: /^\s*[}\]]/ },
    folding: { offSide: true },
    triggerCharacters: ['"'],
  };
}

export function markdownBehavior(): LanguageBehavior {
  return {
    folding: { offSide: true },
    triggerCharacters: [],
  };
}
