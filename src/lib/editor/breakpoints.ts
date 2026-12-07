import { RangeSetBuilder, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, GutterMarker, gutter, type DecorationSet } from "@codemirror/view";

const breakDot = new (class extends GutterMarker {
  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-breakpoint-dot";
    return span;
  }
})();

const stopDot = new (class extends GutterMarker {
  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-debug-stop";
    return span;
  }
})();

const stoppedLine = Decoration.line({ class: "cm-debug-line" });

export function breakpointExtension(
  lines: number[],
  stopped: number | null,
  onToggle: (line: number) => void,
): Extension {
  const marks = new Set(lines);
  return [
    gutter({
      class: "cm-breakpoint-gutter",
      lineMarker(view, line) {
        const number = view.state.doc.lineAt(line.from).number;
        if (stopped === number) return stopDot;
        if (marks.has(number)) return breakDot;
        return null;
      },
      lineMarkerChange: () => true,
      domEventHandlers: {
        mousedown(view, line, event) {
          event.preventDefault();
          onToggle(view.state.doc.lineAt(line.from).number);
          return true;
        },
      },
    }),
    StateField.define<DecorationSet>({
      create(state) {
        return lineHighlight(state.doc, stopped);
      },
      update(value, transaction) {
        if (!transaction.docChanged && !transaction.reconfigured) return value;
        return lineHighlight(transaction.state.doc, stopped);
      },
      provide: (field) => EditorView.decorations.from(field),
    }),
  ];
}

function lineHighlight(doc: { lines: number; line: (number: number) => { from: number } }, stopped: number | null) {
  if (!stopped || stopped < 1 || stopped > doc.lines) return Decoration.none;
  const builder = new RangeSetBuilder<Decoration>();
  builder.add(doc.line(stopped).from, doc.line(stopped).from, stoppedLine);
  return builder.finish();
}
