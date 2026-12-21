export class HeightMap {
  private heights: Float64Array;
  private tree: Float64Array;
  private count: number;

  constructor(count: number, height: number) {
    this.count = Math.max(1, count);
    this.heights = new Float64Array(this.count).fill(height);
    this.tree = new Float64Array(this.count + 1);
    this.build();
  }

  get length(): number {
    return this.count;
  }

  get total(): number {
    return this.prefix(this.count);
  }

  get(line: number): number {
    return this.heights[line - 1] ?? 0;
  }

  set(line: number, height: number) {
    const index = line - 1;
    if (index < 0 || index >= this.count) return;
    const delta = height - (this.heights[index] ?? 0);
    if (delta === 0) return;
    this.heights[index] = height;
    for (let node = index + 1; node <= this.count; node += node & -node) this.tree[node] = (this.tree[node] ?? 0) + delta;
  }

  offsetOf(line: number): number {
    return this.prefix(Math.max(0, Math.min(this.count, line - 1)));
  }

  bottomOf(line: number): number {
    return this.prefix(Math.max(0, Math.min(this.count, line)));
  }

  lineAtY(y: number): number {
    if (y <= 0) return this.firstVisible(1);
    let position = 0;
    let remaining = y;
    let step = 1;
    while (step * 2 <= this.count) step *= 2;
    for (; step > 0; step >>= 1) {
      const next = position + step;
      if (next <= this.count && (this.tree[next] ?? 0) <= remaining) {
        position = next;
        remaining -= this.tree[next] ?? 0;
      }
    }
    const line = Math.min(this.count, position + 1);
    return this.firstVisible(line);
  }

  splice(fromLine: number, removed: number, inserted: number, height: number) {
    const start = Math.max(0, Math.min(this.count, fromLine - 1));
    const end = Math.min(this.count, start + removed);
    const next = new Float64Array(Math.max(1, this.count - (end - start) + inserted));
    next.set(this.heights.subarray(0, start));
    next.fill(height, start, start + inserted);
    next.set(this.heights.subarray(end), start + inserted);
    this.heights = next;
    this.count = next.length;
    this.tree = new Float64Array(this.count + 1);
    this.build();
  }

  reset(count: number, height: number) {
    this.count = Math.max(1, count);
    this.heights = new Float64Array(this.count).fill(height);
    this.tree = new Float64Array(this.count + 1);
    this.build();
  }

  private firstVisible(line: number): number {
    let current = line;
    while (current < this.count && (this.heights[current - 1] ?? 0) === 0) current += 1;
    return current;
  }

  private build() {
    for (let index = 1; index <= this.count; index += 1) {
      this.tree[index] = (this.tree[index] ?? 0) + (this.heights[index - 1] ?? 0);
      const parent = index + (index & -index);
      if (parent <= this.count) this.tree[parent] = (this.tree[parent] ?? 0) + (this.tree[index] ?? 0);
    }
  }

  private prefix(count: number): number {
    let sum = 0;
    for (let node = count; node > 0; node -= node & -node) sum += this.tree[node] ?? 0;
    return sum;
  }
}
