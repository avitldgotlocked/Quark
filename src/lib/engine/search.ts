import { isWordChar } from "./text";

export type SearchQuery = {
  search: string;
  replace?: string;
  caseSensitive?: boolean;
  regexp?: boolean;
  wholeWord?: boolean;
  within?: { from: number; to: number };
};

export type SearchMatch = { from: number; to: number };

export function queryError(query: SearchQuery): string | null {
  if (!query.regexp || !query.search) return null;
  try {
    new RegExp(query.search, query.caseSensitive ? "g" : "gi");
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Invalid regular expression";
  }
}

export function searchMatches(text: string, query: SearchQuery): SearchMatch[] {
  if (!query.search || queryError(query)) return [];
  const matches = query.regexp ? regexMatches(text, query) : literalMatches(text, query);
  if (!query.within) return matches;
  return matches.filter((match) => match.from >= query.within!.from && match.to <= query.within!.to);
}

export function nextMatch(text: string, query: SearchQuery, from: number, wrap: boolean): SearchMatch | null {
  const matches = searchMatches(text, query);
  const found = matches.find((match) => match.from >= from);
  if (found) return found;
  if (wrap && matches.length > 0) return matches[0] ?? null;
  return null;
}

export function previousMatch(text: string, query: SearchQuery, from: number, wrap: boolean): SearchMatch | null {
  const matches = searchMatches(text, query);
  let found: SearchMatch | null = null;
  for (const match of matches) {
    if (match.to <= from) found = match;
  }
  if (found) return found;
  if (wrap && matches.length > 0) return matches[matches.length - 1] ?? null;
  return null;
}

export function replaceOne(
  text: string,
  query: SearchQuery,
  replacement: string,
  from: number,
): { text: string; cursor: number } | null {
  const match = nextMatch(text, query, from, true);
  if (!match) return null;
  const insert = expandReplacement(text, query, match, replacement);
  return {
    text: text.slice(0, match.from) + insert + text.slice(match.to),
    cursor: match.from + insert.length,
  };
}

export function replaceAll(text: string, query: SearchQuery, replacement: string): { text: string; count: number } {
  const matches = searchMatches(text, query);
  if (matches.length === 0) return { text, count: 0 };
  let cursor = 0;
  let next = "";
  for (const match of matches) {
    next += text.slice(cursor, match.from) + expandReplacement(text, query, match, replacement);
    cursor = match.to;
  }
  next += text.slice(cursor);
  return { text: next, count: matches.length };
}

function literalMatches(text: string, query: SearchQuery): SearchMatch[] {
  const needle = query.caseSensitive ? query.search : query.search.toLowerCase();
  const haystack = query.caseSensitive ? text : text.toLowerCase();
  const matches: SearchMatch[] = [];
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const found = haystack.indexOf(needle, from);
    if (found < 0) break;
    const match = { from: found, to: found + needle.length };
    if (!query.wholeWord || wholeWord(text, match)) matches.push(match);
    from = found + Math.max(1, needle.length);
  }
  return matches;
}

function regexMatches(text: string, query: SearchQuery): SearchMatch[] {
  const flags = query.caseSensitive ? "g" : "gi";
  const pattern = new RegExp(query.search, flags);
  const matches: SearchMatch[] = [];
  for (const found of text.matchAll(pattern)) {
    const value = found[0];
    if (!value) {
      if (found.index === undefined) continue;
      const empty = { from: found.index, to: found.index };
      if (!query.wholeWord || wholeWord(text, empty)) matches.push(empty);
      pattern.lastIndex = found.index + 1;
      continue;
    }
    const match = { from: found.index ?? 0, to: (found.index ?? 0) + value.length };
    if (!query.wholeWord || wholeWord(text, match)) matches.push(match);
  }
  return matches;
}

function wholeWord(text: string, match: SearchMatch): boolean {
  const left = match.from > 0 && isWordChar(text, match.from - 1);
  const right = match.to < text.length && isWordChar(text, match.to);
  return !left && !right;
}

function expandReplacement(text: string, query: SearchQuery, match: SearchMatch, replacement: string): string {
  if (!query.regexp) return replacement;
  const flags = query.caseSensitive ? "g" : "gi";
  const pattern = new RegExp(query.search, flags);
  return text.slice(match.from, match.to).replace(pattern, replacement);
}
