import { RangeSetBuilder, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";

const OPEN = "([{";
const CLOSE = ")]}";
const COLORS = ["cm-bracket-0", "cm-bracket-1", "cm-bracket-2", "cm-bracket-3"];

export function bracketColors(): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = colorBrackets(view);
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) this.decorations = colorBrackets(update.view);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}

function colorBrackets(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const range of view.visibleRanges) {
    const text = view.state.sliceDoc(range.from, range.to);
    const stack: { pos: number; kind: number; depth: number }[] = [];
    const marks: { from: number; to: number; className: string }[] = [];
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      const open = OPEN.indexOf(char ?? "");
      if (open >= 0) {
        stack.push({ pos: range.from + index, kind: open, depth: stack.length });
        continue;
      }
      const close = CLOSE.indexOf(char ?? "");
      if (close < 0) continue;
      let found = -1;
      for (let stackIndex = stack.length - 1; stackIndex >= 0; stackIndex -= 1) {
        if (stack[stackIndex]?.kind === close) {
          found = stackIndex;
          break;
        }
      }
      if (found < 0) continue;
      const item = stack[found];
      if (!item) continue;
      stack.splice(found, 1);
      const className = COLORS[item.depth % COLORS.length] ?? COLORS[0];
      marks.push({ from: item.pos, to: item.pos + 1, className });
      marks.push({ from: range.from + index, to: range.from + index + 1, className });
    }
    marks.sort((left, right) => left.from - right.from);
    for (const mark of marks) {
      builder.add(mark.from, mark.to, Decoration.mark({ class: mark.className }));
    }
  }
  return builder.finish();
}
