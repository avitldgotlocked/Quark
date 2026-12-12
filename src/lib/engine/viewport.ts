export function visibleLineRange(
  scrollTop: number,
  viewportHeight: number,
  lineHeight: number,
  lineCount: number,
  overscan = 8,
): { from: number; to: number } {
  const height = Math.max(1, lineHeight);
  const count = Math.max(1, lineCount);
  const first = Math.floor(Math.max(0, scrollTop) / height) + 1;
  const visible = Math.ceil(viewportHeight / height);
  const from = Math.max(1, first - overscan);
  const to = Math.min(count, first + visible + overscan);
  return { from, to: Math.max(from, to) };
}

export function viewportFromHeights(
  scrollTop: number,
  viewportHeight: number,
  heights: number[],
  overscan = 8,
): { from: number; to: number; top: number } {
  if (heights.length === 0) return { from: 1, to: 1, top: 0 };
  const offsets: number[] = [0];
  for (const height of heights) offsets.push((offsets[offsets.length - 1] ?? 0) + height);
  const total = offsets[offsets.length - 1] ?? 0;
  const topEdge = Math.min(Math.max(0, scrollTop), total);
  let first = 0;
  while (first < heights.length - 1 && (offsets[first + 1] ?? 0) <= topEdge) first += 1;
  let last = first;
  while (last < heights.length - 1 && (offsets[last + 1] ?? 0) < topEdge + viewportHeight) last += 1;
  const from = Math.max(1, first + 1 - overscan);
  const to = Math.min(heights.length, last + 1 + overscan);
  return { from, to, top: offsets[from - 1] ?? 0 };
}
