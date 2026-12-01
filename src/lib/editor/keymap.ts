import { indentWithTab } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { EditorState, Prec, type Extension } from "@codemirror/state";
import { EditorView, highlightWhitespace, keymap, layer, RectangleMarker } from "@codemirror/view";
import { DEFAULT_FONT_FAMILY } from "$lib/settings";
import { indentGuides } from "./guides";

export function editorTabKeymap(): Extension {
  return Prec.highest(keymap.of([indentWithTab]));
}

export function editorAppearance(
  fontSize: number,
  tabSize: number,
  wordWrap: boolean,
  useTabs = false,
  fontFamily = DEFAULT_FONT_FAMILY,
  showWhitespace = false,
  showRuler = false,
  rulerColumn = 80,
): Extension {
  return [
    EditorState.tabSize.of(tabSize),
    indentUnit.of(useTabs ? "\t" : " ".repeat(Math.max(1, tabSize))),
    indentGuides(tabSize, useTabs),
    EditorView.theme({
      "&": { height: "100%", fontSize: `${fontSize}px`, fontFamily },
      ".cm-scroller": {
        overflow: "auto",
        fontFamily,
      },
      ".cm-ruler": {
        borderLeft: "1px solid var(--border)",
      },
    }),
    wordWrap ? EditorView.lineWrapping : [],
    showWhitespace ? highlightWhitespace() : [],
    showRuler ? rulerGuide(rulerColumn) : [],
  ];
}

function rulerGuide(column: number): Extension {
  return layer({
    above: false,
    markers(view) {
      const left = Math.round(view.defaultCharacterWidth * column);
      const height = Math.max(view.contentHeight, 1);
      return [new RectangleMarker("cm-ruler", left, 0, 1, height)];
    },
    update(update) {
      return update.docChanged || update.viewportChanged || update.geometryChanged;
    },
  });
}
