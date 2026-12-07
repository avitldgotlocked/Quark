export type SourceLocation = {
  path: string;
  line: number;
  start: number;
  end: number;
};

type Pattern = {
  expression: RegExp;
  path: number;
  line: number;
};

const patterns: Pattern[] = [
  { expression: /File "([^"]+)", line (\d+)/g, path: 1, line: 2 },
  { expression: /\(([^()]+):(\d+):\d+\)/g, path: 1, line: 2 },
  { expression: /panicked at '([^']+):(\d+):\d+'/g, path: 1, line: 2 },
  { expression: /panicked at ([^\s:]+):(\d+):\d+/g, path: 1, line: 2 },
  { expression: /-->\s*(\S+):(\d+):\d+/g, path: 1, line: 2 },
  { expression: /((?:[A-Za-z]:[\\/]|\/)[^\s:"]+\.go):(\d+)/g, path: 1, line: 2 },
  { expression: /at\s+(\S+\.rs):(\d+)/g, path: 1, line: 2 },
  { expression: / in ((?:[A-Za-z]:[\\/]|\/)[^\s:]+\.php) on line (\d+)/g, path: 1, line: 2 },
  { expression: /#\d+\s+((?:[A-Za-z]:[\\/]|\/)[^\s()]+\.php)\((\d+)\)/g, path: 1, line: 2 },
];

export function findLocations(text: string): SourceLocation[] {
  const found: SourceLocation[] = [];
  for (const pattern of patterns) {
    pattern.expression.lastIndex = 0;
    for (const match of text.matchAll(pattern.expression)) {
      const path = match[pattern.path]?.trim();
      const line = Number(match[pattern.line]);
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (!path || !Number.isInteger(line) || line < 1 || skipPath(path)) continue;
      if (found.some((item) => start < item.end && end > item.start)) continue;
      found.push({ path, line, start, end });
    }
  }
  found.sort((left, right) => left.start - right.start);
  return found;
}

function skipPath(path: string): boolean {
  return path.startsWith("node:") || path.includes("node:internal") || path.startsWith("internal/");
}
