export function scoreMatch(query: string, text: string): number | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return 1;
  const hay = text.toLowerCase();
  let score = 0;
  let from = 0;
  let previous = -2;
  let streak = 0;
  for (const char of needle) {
    const found = hay.indexOf(char, from);
    if (found < 0) return null;
    if (found === previous + 1) {
      streak += 1;
      score += 8 + streak * 2;
    } else {
      streak = 0;
      score += 1;
    }
    const boundary = found === 0 || "/._- ".includes(hay[found - 1] ?? "");
    if (boundary) score += 4;
    previous = found;
    from = found + 1;
  }
  return score - hay.length * 0.01;
}

export function rankItems<T extends { title: string; recent?: boolean }>(items: T[], query: string): T[] {
  const empty = query.trim().length === 0;
  const ranked = items
    .map((item, index) => {
      const matched = scoreMatch(query, item.title);
      if (matched === null) return null;
      const recentBonus = item.recent ? (empty ? 100 : 20) : 0;
      return { item, index, score: matched + recentBonus };
    })
    .filter((entry): entry is { item: T; index: number; score: number } => entry !== null);
  ranked.sort((left, right) => right.score - left.score || left.index - right.index);
  return ranked.map((entry) => entry.item);
}
