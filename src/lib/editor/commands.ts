import {
  indentLess,
  indentMore,
  redo,
  selectAll,
  toggleComment,
  undo,
} from "@codemirror/commands";
import { findNext, findPrevious, gotoLine, openSearchPanel } from "@codemirror/search";
import { foldAll, foldCode, unfoldAll, unfoldCode } from "@codemirror/language";
import { Prec } from "@codemirror/state";
import { EditorView, keymap, type Command } from "@codemirror/view";

export type EditorAction =
  | "undo"
  | "redo"
  | "cut"
  | "copy"
  | "paste"
  | "selectAll"
  | "find"
  | "replace"
  | "gotoLine"
  | "comment"
  | "duplicate"
  | "moveUp"
  | "moveDown"
  | "indent"
  | "outdent"
  | "findNext"
  | "findPrevious"
  | "fold"
  | "unfold"
  | "foldAll"
  | "unfoldAll";

export function editorCommandKeymap() {
  return Prec.high(keymap.of([]));
}

export async function performEditorAction(view: EditorView, action: EditorAction) {
  const command = actionCommand(action);
  if (command) command(view);
  if (action === "cut") await cutSelection(view);
  if (action === "copy") await copySelection(view);
  if (action === "paste") await pasteClipboard(view);
  view.focus();
}

export function revealLine(view: EditorView, line: number) {
  const clamped = Math.min(view.state.doc.lines, Math.max(1, Math.floor(line)));
  const info = view.state.doc.line(clamped);
  view.dispatch({ selection: { anchor: info.from }, scrollIntoView: true });
  view.focus();
}

export function restoreCursor(view: EditorView, head: number, scrollTop: number) {
  const anchor = Math.min(Math.max(0, Math.round(head)), view.state.doc.length);
  view.dispatch({ selection: { anchor } });
  view.scrollDOM.scrollTop = Math.max(0, scrollTop);
}

function actionCommand(action: EditorAction): Command | null {
  switch (action) {
    case "undo":
      return undo;
    case "redo":
      return redo;
    case "selectAll":
      return selectAll;
    case "find":
    case "replace":
      return openSearchPanel;
    case "gotoLine":
      return gotoLine;
    case "comment":
      return toggleComment;
    case "duplicate":
      return duplicateLines;
    case "moveUp":
      return (view) => moveLines(view, -1);
    case "moveDown":
      return (view) => moveLines(view, 1);
    case "indent":
      return indentMore;
    case "outdent":
      return indentLess;
    case "findNext":
      return findNext;
    case "findPrevious":
      return findPrevious;
    case "fold":
      return foldCode;
    case "unfold":
      return unfoldCode;
    case "foldAll":
      return foldAll;
    case "unfoldAll":
      return unfoldAll;
    default:
      return null;
  }
}

function duplicateLines(view: EditorView): boolean {
  const blocks = lineBlocks(view);
  if (blocks.length === 0) return false;
  view.dispatch({
    changes: blocks.map((block) => ({
      from: block.to,
      to: block.to,
      insert: `\n${view.state.sliceDoc(block.from, block.to)}`,
    })),
  });
  return true;
}

function moveLines(view: EditorView, direction: -1 | 1): boolean {
  const doc = view.state.doc;
  const blocks = lineBlocks(view);
  if (blocks.length === 0) return false;
  if (direction < 0 && blocks.some((block) => block.start === 1)) return false;
  if (direction > 0 && blocks.some((block) => block.end === doc.lines)) return false;
  const ordered = direction > 0 ? [...blocks].reverse() : blocks;
  view.dispatch({
    changes: ordered.map((block) => {
      if (direction < 0) {
        const previous = doc.line(block.start - 1);
        const blockText = doc.sliceString(block.from, block.to);
        const previousText = doc.sliceString(previous.from, previous.to);
        return { from: previous.from, to: block.to, insert: `${blockText}\n${previousText}` };
      }
      const next = doc.line(block.end + 1);
      const blockText = doc.sliceString(block.from, block.to);
      const nextText = doc.sliceString(next.from, next.to);
      return { from: block.from, to: next.to, insert: `${nextText}\n${blockText}` };
    }),
  });
  return true;
}

function lineBlocks(view: EditorView) {
  const doc = view.state.doc;
  const raw = view.state.selection.ranges.map((range) => {
    const start = doc.lineAt(range.from);
    let endPos = range.to;
    if (endPos > range.from && endPos === doc.lineAt(endPos).from) endPos -= 1;
    const end = doc.lineAt(Math.max(start.from, endPos));
    return { from: start.from, to: end.to, start: start.number, end: end.number };
  });
  raw.sort((left, right) => left.from - right.from);
  const merged: { from: number; to: number; start: number; end: number }[] = [];
  for (const block of raw) {
    const last = merged[merged.length - 1];
    if (last && block.start <= last.end + 1) {
      last.to = Math.max(last.to, block.to);
      last.end = Math.max(last.end, block.end);
    } else {
      merged.push({ ...block });
    }
  }
  return merged;
}

function selectedText(view: EditorView): string {
  const { from, to } = view.state.selection.main;
  return view.state.sliceDoc(from, to);
}

async function cutSelection(view: EditorView) {
  const text = selectedText(view);
  if (text) await navigator.clipboard.writeText(text);
  view.dispatch(view.state.replaceSelection(""));
}

async function copySelection(view: EditorView) {
  await navigator.clipboard.writeText(selectedText(view));
}

async function pasteClipboard(view: EditorView) {
  const text = await navigator.clipboard.readText();
  view.dispatch(view.state.replaceSelection(text));
}
