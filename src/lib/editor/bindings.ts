import { foldAll, foldCode, unfoldAll, unfoldCode } from "@codemirror/language";
import { findNext, findPrevious, selectNextOccurrence } from "@codemirror/search";
import { Prec, type Extension } from "@codemirror/state";
import { keymap, type Command } from "@codemirror/view";
import { codeMirrorKey, editorCommands } from "$lib/keybindings";
import { performEditorAction, type EditorAction } from "./commands";

const editorActions: Record<string, EditorAction | Command> = {
  "edit.find": "find",
  "edit.replace": "replace",
  "edit.goto": "gotoLine",
  "edit.comment": "comment",
  "edit.moveUp": "moveUp",
  "edit.moveDown": "moveDown",
  "edit.findNext": findNext,
  "edit.findPrevious": findPrevious,
  "edit.selectNext": selectNextOccurrence,
  "edit.fold": foldCode,
  "edit.unfold": unfoldCode,
  "edit.foldAll": foldAll,
  "edit.unfoldAll": unfoldAll,
};

export function bindingKeymap(resolved: Record<string, string>): Extension {
  const bindings = Object.entries(resolved)
    .filter(([command]) => editorCommands.has(command) && editorActions[command])
    .map(([command, chord]) => ({
      key: codeMirrorKey(chord),
      preventDefault: true,
      run: (view: Parameters<Command>[0]) => {
        const action = editorActions[command];
        if (typeof action === "string") {
          void performEditorAction(view, action);
          return true;
        }
        return action(view);
      },
    }));
  return Prec.high(
    keymap.of(bindings.filter((binding, index, all) => all.findIndex((item) => item.key === binding.key) === index)),
  );
}
