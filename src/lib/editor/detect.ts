const SAMPLE = 12_000;

const HTML_TAGS = new Set([
  "html", "head", "body", "div", "span", "p", "a", "ul", "ol", "li", "h1", "h2", "h3", "table", "section",
  "article", "main", "header", "footer", "form", "input", "img", "br", "button", "script", "style", "nav",
]);

/**
 * Guess a language from the text of a file whose name does not already decide one.
 * A short or ordinary note stays plain text until the contents are distinctive.
 */
export function detectLanguage(text: string): string | null {
  const sample = text.length > SAMPLE ? text.slice(0, SAMPLE) : text;
  const trimmed = sample.trim();
  if (trimmed.length < 2) return null;
  const shebang = shebangLanguage(trimmed);
  if (shebang) return shebang;
  if (/<\?php\b/i.test(trimmed)) return "php";
  if (/^<\?xml\b/i.test(trimmed)) return "xml";
  if (/^<!doctype html\b/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) return "html";
  if (looksLikeJson(trimmed)) return "json";
  if (looksLikeSvelte(sample)) return null;

  const scores = new Map<string, number>();
  const add = (id: string, points: number) => scores.set(id, (scores.get(id) ?? 0) + points);
  scoreMarkdown(sample, add);
  scorePython(sample, add);
  scoreScript(sample, add);
  scoreRust(sample, add);
  scoreGo(sample, add);
  scoreHtml(sample, add);
  scoreCss(sample, add);
  return choose(scores);
}

function shebangLanguage(text: string): string | null {
  const line = /^#!.*/.exec(text)?.[0].toLowerCase();
  if (!line) return null;
  if (line.includes("python")) return "python";
  if (line.includes("node")) return "javascript";
  if (line.includes("ruby")) return "ruby";
  if (line.includes("perl")) return "perl";
  if (line.includes("php")) return "php";
  if (/\b(bash|zsh|sh)\b/.test(line)) return "shell";
  return null;
}

function looksLikeSvelte(sample: string): boolean {
  return /<svelte:|\{@(?:html|render|const|debug)\b|\{[#:/](?:if|each|await|key|snippet|else|then|catch)\b|\{\/(?:if|each|await|key|snippet)\}/.test(sample);
}

function looksLikeJson(text: string): boolean {
  if (!/^[[{]/.test(text)) return false;
  try {
    const value = JSON.parse(text);
    return value !== null && typeof value === "object";
  } catch {
    return false;
  }
}

function scoreMarkdown(sample: string, add: (id: string, points: number) => void) {
  const headings = count(sample, /^#{1,6}[ \t]+\S/gm);
  if (headings >= 2) add("markdown", 8);
  else if (headings === 1) add("markdown", 5);
  if (count(sample, /^```|^~~~/gm) > 0) add("markdown", 5);
  const quotes = count(sample, /^>[ \t]\S/gm);
  if (quotes > 0) add("markdown", Math.min(4, quotes * 2));
  const lists = count(sample, /^[ \t]*([-*+]|\d+\.)[ \t]+\S/gm);
  if (lists >= 2) add("markdown", 4);
  else if (lists === 1) add("markdown", 2);
  if (/\[[^\]\n]+\]\([^)\s]+\)/.test(sample)) add("markdown", 4);
  if (/!\[[^\]]*\]\([^)\s]+\)/.test(sample)) add("markdown", 4);
  if (/(\*\*|__)[^\s*_][^*\n]*\1/.test(sample)) add("markdown", 2);
  if (/^---[ \t]*$/m.test(sample) && /^[\w.-]+:[ \t]+\S/m.test(sample)) add("markdown", 4);
}

function scorePython(sample: string, add: (id: string, points: number) => void) {
  if (/^[ \t]*def[ \t]+\w+[ \t]*\(/m.test(sample)) add("python", 5);
  if (/^[ \t]*class[ \t]+\w+[ \t]*[(:]/m.test(sample)) add("python", 4);
  if (/^[ \t]*(from[ \t]+\w+[ \t]+import[ \t]+\w+|import[ \t]+\w+)/m.test(sample)) add("python", 4);
  if (/^[ \t]*(elif|except|finally)\b/m.test(sample)) add("python", 3);
}

function scoreScript(sample: string, add: (id: string, points: number) => void) {
  let script = 0;
  if (/\b(function|class)[ \t]+\w+[ \t]*\(/.test(sample)) script += 4;
  if (/\b(const|let|var)[ \t]+\w+[ \t]*=/.test(sample)) script += 4;
  if (/=>/.test(sample)) script += 2;
  if (/^[ \t]*(import|export)[ \t]/m.test(sample)) script += 4;
  if (/\bconsole\./.test(sample)) script += 2;
  let typed = 0;
  if (/\binterface[ \t]+\w+/.test(sample)) typed += 5;
  if (/\btype[ \t]+\w+[ \t]*=/.test(sample)) typed += 5;
  if (/:[ \t]*(string|number|boolean|any|unknown|void)\b/.test(sample)) typed += 3;
  if (script + typed < 4) return;
  add(typed >= 3 ? "typescript" : "javascript", script + typed);
}

function scoreRust(sample: string, add: (id: string, points: number) => void) {
  if (/\bfn[ \t]+\w+[ \t]*\(/.test(sample)) add("rust", 5);
  if (/\b(let mut |impl |println!|pub fn |use \w+::)/.test(sample)) add("rust", 4);
}

function scoreGo(sample: string, add: (id: string, points: number) => void) {
  if (/^package[ \t]+[a-z]\w*/m.test(sample)) add("go", 6);
  if (/^func[ \t]+(\([^)]+\)[ \t]+)?\w+/m.test(sample)) add("go", 4);
}

function scoreHtml(sample: string, add: (id: string, points: number) => void) {
  const tags = sample.match(/<\/?[A-Za-z][\w:-]*/g) ?? [];
  if (tags.length >= 2) {
    add("html", 5);
    return;
  }
  const open = /^[ \t]*<\/?([A-Za-z][\w:-]*)/m.exec(sample);
  if (open && HTML_TAGS.has((open[1] ?? "").toLowerCase())) add("html", 5);
}

function scoreCss(sample: string, add: (id: string, points: number) => void) {
  if (/[.#]?[\w-]+\s*\{[^}]*\b(color|margin|padding|display|font-size|background|width|height)\s*:/i.test(sample)) add("css", 6);
}

function choose(scores: Map<string, number>): string | null {
  const ranked = [...scores.entries()].filter(([, score]) => score >= 4).sort((left, right) => right[1] - left[1]);
  const best = ranked[0];
  if (!best) return null;
  const second = ranked[1];
  if (!second || best[1] >= second[1] + 2) return best[0];
  if (best[0] === "markdown" && second[1] >= best[1]) return second[0];
  return best[0];
}

function count(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}
