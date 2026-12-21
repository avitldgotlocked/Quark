import { Document } from "./document";
import { sameSelection, type Selection } from "./selection";

export type HistoryEdit = {
  from: number;
  removed: string;
  inserted: string;
};

export type HistoryKind = "type" | "delete" | "other";

export type HistoryGroup = {
  edits: HistoryEdit[];
  before: Selection | null;
  after: Selection | null;
  kind: HistoryKind;
  time: number;
};

export type HistoryResult = {
  edits: HistoryEdit[];
  selection: Selection | null;
  from: number;
};

const LIMIT = 1000;
const MERGE_MS = 500;

export class History {
  private undoStack: HistoryGroup[] = [];
  private redoStack: HistoryGroup[] = [];
  private open: HistoryGroup | null = null;
  private sealed = true;

  begin(selection: Selection | null = null, kind: HistoryKind = "other", now = Date.now()) {
    if (this.open) return;
    const last = this.undoStack[this.undoStack.length - 1];
    if (
      !this.sealed &&
      last &&
      kind !== "other" &&
      last.kind === kind &&
      now - last.time < MERGE_MS &&
      selection &&
      last.after &&
      sameSelection(selection, last.after)
    ) {
      this.undoStack.pop();
      this.open = last;
      return;
    }
    this.open = { edits: [], before: selection, after: null, kind, time: now };
  }

  end(selection: Selection | null = null, now = Date.now()) {
    const group = this.open;
    this.open = null;
    if (!group || group.edits.length === 0) return;
    group.after = selection ?? group.after;
    group.time = now;
    this.undoStack.push(group);
    if (this.undoStack.length > LIMIT) this.undoStack.splice(0, this.undoStack.length - LIMIT);
    this.sealed = group.kind === "other";
  }

  seal() {
    this.sealed = true;
  }

  get isOpen(): boolean {
    return this.open !== null;
  }

  apply(doc: Document, from: number, to: number, inserted: string) {
    let start = from;
    let end = to;
    if (start > end) {
      const swap = start;
      start = end;
      end = swap;
    }
    const removed = doc.slice(start, end);
    if (removed === inserted) return;
    doc.replace(start, end, inserted);
    const edit = { from: start, removed, inserted };
    this.redoStack.length = 0;
    if (this.open) this.open.edits.push(edit);
    else {
      this.undoStack.push({ edits: [edit], before: null, after: null, kind: "other", time: Date.now() });
      this.sealed = true;
    }
  }

  undo(doc: Document): HistoryResult | null {
    this.end();
    const group = this.undoStack.pop();
    if (!group) return null;
    let from = doc.length;
    for (let index = group.edits.length - 1; index >= 0; index -= 1) {
      const edit = group.edits[index];
      if (!edit) continue;
      doc.replace(edit.from, edit.from + edit.inserted.length, edit.removed);
      from = Math.min(from, edit.from);
    }
    this.redoStack.push(group);
    this.sealed = true;
    const last = group.edits[0];
    return { edits: group.edits, selection: group.before, from: Math.min(from, last?.from ?? from) };
  }

  redo(doc: Document): HistoryResult | null {
    this.end();
    const group = this.redoStack.pop();
    if (!group) return null;
    let from = doc.length;
    for (const edit of group.edits) {
      doc.replace(edit.from, edit.from + edit.removed.length, edit.inserted);
      from = Math.min(from, edit.from);
    }
    this.undoStack.push(group);
    this.sealed = true;
    return { edits: group.edits, selection: group.after, from };
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0 || (this.open?.edits.length ?? 0) > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }
}
