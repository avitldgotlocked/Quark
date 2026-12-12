import { Document } from "./document";

export type HistoryEdit = {
  from: number;
  removed: string;
  inserted: string;
};

export class History {
  private undoStack: HistoryEdit[][] = [];
  private redoStack: HistoryEdit[][] = [];
  private open: HistoryEdit[] | null = null;

  begin() {
    if (!this.open) this.open = [];
  }

  end() {
    if (this.open && this.open.length > 0) this.undoStack.push(this.open);
    this.open = null;
  }

  extend(doc: Document, from: number, to: number, inserted: string): boolean {
    const last = this.open?.[this.open.length - 1];
    if (!this.open || !last || last.removed !== "" || to !== from || last.from + last.inserted.length !== from) return false;
    this.apply(doc, from, to, inserted);
    return true;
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
    if (this.open) this.open.push(edit);
    else this.undoStack.push([edit]);
  }

  undo(doc: Document): HistoryEdit[] | null {
    this.end();
    const group = this.undoStack.pop();
    if (!group) return null;
    for (let index = group.length - 1; index >= 0; index -= 1) {
      const edit = group[index];
      if (!edit) continue;
      doc.replace(edit.from, edit.from + edit.inserted.length, edit.removed);
    }
    this.redoStack.push(group);
    return group;
  }

  redo(doc: Document): HistoryEdit[] | null {
    const group = this.redoStack.pop();
    if (!group) return null;
    for (const edit of group) {
      doc.replace(edit.from, edit.from + edit.removed.length, edit.inserted);
    }
    this.undoStack.push(group);
    return group;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0 || (this.open?.length ?? 0) > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }
}
