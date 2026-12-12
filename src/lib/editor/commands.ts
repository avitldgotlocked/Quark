import type { EngineView } from "$lib/engine/view";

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

export async function performEditorAction(view: EngineView, action: EditorAction) {
  await view.perform(action);
}
