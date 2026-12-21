import type { SelectionUnit } from "./selection";

export type DragState =
  | {
      kind: "select";
      unit: SelectionUnit;
      origin: { from: number; to: number };
      add: boolean;
      base: { anchor: number; head: number }[];
      primary: number;
    }
  | { kind: "rect"; line: number; column: number }
  | { kind: "gutter"; origin: { from: number; to: number } }
  | { kind: "pending-move"; offset: number; x: number; y: number }
  | { kind: "move"; text: string; from: number; to: number; drop: number | null };

export function edgeVelocity(position: number, start: number, end: number, margin: number, max: number): number {
  if (position < start + margin) {
    const distance = start + margin - position;
    return -Math.min(max, (distance / margin) ** 1.6 * 4 + distance * 0.35);
  }
  if (position > end - margin) {
    const distance = position - (end - margin);
    return Math.min(max, (distance / margin) ** 1.6 * 4 + distance * 0.35);
  }
  return 0;
}

export class AutoScroller {
  private frame = 0;
  private last = 0;
  private pointer: { x: number; y: number } | null = null;

  constructor(
    private readonly scroller: HTMLElement,
    private readonly lineHeight: () => number,
    private readonly onTick: (x: number, y: number) => void,
  ) {}

  update(x: number, y: number) {
    this.pointer = { x, y };
    if (this.velocity().x !== 0 || this.velocity().y !== 0) this.start();
  }

  stop() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.pointer = null;
  }

  private start() {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame((time) => this.tick(time));
  }

  private velocity(): { x: number; y: number } {
    if (!this.pointer) return { x: 0, y: 0 };
    const rect = this.scroller.getBoundingClientRect();
    const margin = Math.max(8, this.lineHeight());
    const maxY = Math.max(this.scroller.clientHeight, 200) / 18;
    const maxX = Math.max(this.scroller.clientWidth, 200) / 24;
    const gutter = this.scroller.querySelector(".qe-gutter")?.getBoundingClientRect().width ?? 0;
    const y = edgeVelocity(this.pointer.y, rect.top, rect.top + this.scroller.clientHeight, margin, maxY);
    const x = edgeVelocity(this.pointer.x, rect.left + gutter, rect.left + this.scroller.clientWidth, margin, maxX);
    return { x: this.scroller.scrollWidth > this.scroller.clientWidth ? x : 0, y };
  }

  private tick(time: number) {
    this.frame = 0;
    if (!this.pointer) return;
    const velocity = this.velocity();
    if (velocity.x === 0 && velocity.y === 0) return;
    const scale = Math.min(4, Math.max(0.5, (time - this.last) / 16.7));
    this.last = time;
    const top = this.scroller.scrollTop;
    const left = this.scroller.scrollLeft;
    this.scroller.scrollTop = top + velocity.y * scale;
    this.scroller.scrollLeft = left + velocity.x * scale;
    const rect = this.scroller.getBoundingClientRect();
    const x = Math.min(Math.max(this.pointer.x, rect.left + 1), rect.left + this.scroller.clientWidth - 1);
    const y = Math.min(Math.max(this.pointer.y, rect.top + 1), rect.top + this.scroller.clientHeight - 1);
    this.onTick(x, y);
    if (this.scroller.scrollTop === top && this.scroller.scrollLeft === left) return;
    this.frame = requestAnimationFrame((next) => this.tick(next));
  }
}
