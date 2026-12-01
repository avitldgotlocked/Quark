import { indentWithTab } from "@codemirror/commands";
import { Prec, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import expandAbbreviation from "emmet";

export function expandEmmetAbbreviation(abbreviation: string, languageId: string): string | null {
  const syntax = languageId === "css" ? "css" : "html";
  try {
    const expanded = expandAbbreviation(abbreviation, { syntax });
    if (!expanded || expanded.trim() === abbreviation.trim()) return null;
    return expanded;
  } catch {
    return null;
  }
}

export function emmetKeymap(languageId: string): Extension {
  if (languageId !== "html" && languageId !== "css") return [];
  return Prec.highest(
    keymap.of([
      {
        key: "Tab",
        run: (view) => expandAtCaret(view, languageId) || indentWithTab.run?.(view) || false,
      },
    ]),
  );
}

function expandAtCaret(view: EditorView, languageId: string): boolean {
  const range = view.state.selection.main;
  if (!range.empty) return false;
  const line = view.state.doc.lineAt(range.head);
  const before = view.state.sliceDoc(line.from, range.head);
  const match = before.match(/[^\s]+$/);
  if (!match) return false;
  const expanded = expandEmmetAbbreviation(match[0], languageId);
  if (!expanded) return false;
  const from = range.head - match[0].length;
  view.dispatch({
    changes: { from, to: range.head, insert: expanded },
    selection: { anchor: from + expanded.length },
  });
  return true;
}
