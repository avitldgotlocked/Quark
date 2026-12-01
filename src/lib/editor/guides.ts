import { RangeSetBuilder, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from "@codemirror/view";

class GuideWidget extends WidgetType {
  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-indent-guide";
    return span;
  }
}

export function indentGuides(tabSize: number, useTabs: boolean): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = guidesFor(view, tabSize, useTabs);
      }
      update(update: { docChanged: boolean; viewportChanged: boolean; view: EditorView }) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = guidesFor(update.view, tabSize, useTabs);
        }
      }
    },
    { decorations: (value) => value.decorations },
  );
}

function guidesFor(view: EditorView, tabSize: number, useTabs: boolean): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const width = Math.max(1, tabSize);
  for (const range of view.visibleRanges) {
    for (let lineNumber = view.state.doc.lineAt(range.from).number; ; lineNumber += 1) {
      const line = view.state.doc.line(lineNumber);
      if (line.from > range.to) break;
      const text = line.text;
      let columns = 0;
      let index = 0;
      while (index < text.length) {
        if (text[index] === "\t") {
          columns += width;
          index += 1;
        } else if (text[index] === " ") {
          columns += 1;
          index += 1;
        } else break;
      }
      const levels = Math.floor(columns / width);
      for (let level = 1; level <= levels; level += 1) {
        const offset = useTabs ? level : level * width;
        const position = line.from + Math.min(offset, index);
        builder.add(position, position, Decoration.widget({ widget: new GuideWidget(), side: -1 }));
      }
      if (lineNumber >= view.state.doc.lines) break;
    }
  }
  return builder.finish();
}
