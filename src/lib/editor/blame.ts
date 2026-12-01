import { RangeSetBuilder, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from "@codemirror/view";

class BlameWidget extends WidgetType {
  constructor(private text: string) {
    super();
  }

  eq(other: WidgetType) {
    return other instanceof BlameWidget && other.text === this.text;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-blame";
    const label = document.createElement("span");
    label.className = "cm-blame-label";
    label.textContent = this.text;
    span.append(label);
    return span;
  }

  ignoreEvent() {
    return true;
  }
}

export function blameExtension(text: string): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = blameLine(view, text);
      }
      update(update: { docChanged: boolean; selectionSet: boolean; viewportChanged: boolean; view: EditorView }) {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = blameLine(update.view, text);
        }
      }
    },
    { decorations: (value) => value.decorations },
  );
}

function blameLine(view: EditorView, text: string): DecorationSet {
  if (!text) return Decoration.none;
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  if (!line.text.trim()) return Decoration.none;
  const builder = new RangeSetBuilder<Decoration>();
  builder.add(line.to, line.to, Decoration.widget({ widget: new BlameWidget(text), side: 1 }));
  return builder.finish();
}
