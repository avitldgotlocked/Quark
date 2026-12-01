import { StateEffect, StateField, type Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  showTooltip,
  type DecorationSet,
  type Tooltip,
  type ViewUpdate,
} from "@codemirror/view";
import { lspRequest } from "$lib/api";
import { positionToOffset, type LspPosition } from "$lib/lsp/edits";
import { pathToUri } from "$lib/lsp/uri";

const MAX_HINTS = 200;

class InlayWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }

  eq(other: InlayWidget) {
    return other.text === this.text;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-inlay";
    span.textContent = this.text;
    return span;
  }

  ignoreEvent() {
    return true;
  }
}

function hintLabel(label: unknown): string {
  if (typeof label === "string") return label;
  if (!Array.isArray(label)) return "";
  return label
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "value" in part) {
        return String((part as { value?: unknown }).value ?? "");
      }
      return "";
    })
    .join("");
}

function inlayDecorations(text: string, result: unknown): DecorationSet {
  if (!Array.isArray(result)) return Decoration.none;
  const ranges = [];
  for (const item of result.slice(0, MAX_HINTS)) {
    if (!item || typeof item !== "object") continue;
    const hint = item as {
      position?: LspPosition;
      label?: unknown;
      paddingLeft?: boolean;
      paddingRight?: boolean;
    };
    if (!hint.position || typeof hint.position.line !== "number" || typeof hint.position.character !== "number") {
      continue;
    }
    let label = hintLabel(hint.label);
    if (!label) continue;
    if (hint.paddingLeft) label = ` ${label}`;
    if (hint.paddingRight) label = `${label} `;
    const at = positionToOffset(text, hint.position);
    ranges.push(Decoration.widget({ widget: new InlayWidget(label), side: 1 }).range(at));
  }
  return Decoration.set(ranges, true);
}

function inlayPlugin(path: string, language: string): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations = Decoration.none;
      timer = 0;
      generation = 0;
      applying = false;

      constructor(readonly view: EditorView) {
        this.schedule();
      }

      update(update: ViewUpdate) {
        if (this.applying) return;
        if (update.docChanged || update.viewportChanged) this.schedule();
      }

      destroy() {
        window.clearTimeout(this.timer);
        this.generation += 1;
      }

      schedule() {
        window.clearTimeout(this.timer);
        const generation = ++this.generation;
        this.timer = window.setTimeout(() => void this.load(generation), 300);
      }

      async load(generation: number) {
        if (generation !== this.generation) return;
        const doc = this.view.state.doc;
        const end = doc.line(doc.lines);
        let result: unknown = null;
        try {
          result = await lspRequest(language, "textDocument/inlayHint", {
            textDocument: { uri: pathToUri(path) },
            range: {
              start: { line: 0, character: 0 },
              end: { line: end.number - 1, character: end.length },
            },
          });
        } catch {
          return;
        }
        if (generation !== this.generation || !this.view.dom.isConnected) return;
        this.applying = true;
        this.decorations = inlayDecorations(this.view.state.doc.toString(), result);
        this.view.dispatch({});
        this.applying = false;
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}

const setSignature = StateEffect.define<Tooltip | null>();

const signatureField = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setSignature)) return effect.value;
    }
    if (transaction.docChanged) return null;
    return value;
  },
  provide: (field) => showTooltip.from(field),
});

function signatureTooltip(result: unknown, pos: number): Tooltip | null {
  if (!result || typeof result !== "object") return null;
  const help = result as {
    signatures?: { label?: string; parameters?: { label?: string | [number, number] }[] }[];
    activeSignature?: number;
    activeParameter?: number;
  };
  const signatures = help.signatures ?? [];
  if (signatures.length === 0) return null;
  const index = Math.min(Math.max(help.activeSignature ?? 0, 0), signatures.length - 1);
  const signature = signatures[index];
  const label = signature?.label ?? "";
  if (!label) return null;
  const parameter = signature.parameters?.[help.activeParameter ?? 0];
  return {
    pos,
    above: true,
    create() {
      const dom = document.createElement("div");
      dom.className = "cm-signature";
      if (parameter && Array.isArray(parameter.label)) {
        const start = parameter.label[0];
        const end = parameter.label[1];
        if (start >= 0 && end >= start && end <= label.length) {
          dom.append(label.slice(0, start));
          const mark = document.createElement("strong");
          mark.textContent = label.slice(start, end);
          dom.append(mark);
          dom.append(label.slice(end));
          return { dom };
        }
      }
      dom.textContent = label;
      return { dom };
    },
  };
}

function signaturePlugin(path: string, language: string): Extension {
  return [
    signatureField,
    ViewPlugin.fromClass(
      class {
        generation = 0;

        update(update: ViewUpdate) {
          if (!update.docChanged) return;
          let trigger = false;
          update.changes.iterChanges((_from, _to, _fromB, _toB, inserted) => {
            const text = inserted.toString();
            if (text.endsWith("(") || text.endsWith(",")) trigger = true;
          });
          const generation = ++this.generation;
          if (!trigger) return;
          const view = update.view;
          const pos = view.state.selection.main.head;
          const line = view.state.doc.lineAt(pos);
          void lspRequest(language, "textDocument/signatureHelp", {
            textDocument: { uri: pathToUri(path) },
            position: { line: line.number - 1, character: pos - line.from },
          })
            .then((result) => {
              if (generation !== this.generation) return;
              const head = view.state.selection.main.head;
              view.dispatch({ effects: setSignature.of(signatureTooltip(result, head)) });
            })
            .catch(() => {
              if (generation !== this.generation) return;
              view.dispatch({ effects: setSignature.of(null) });
            });
        }
      },
    ),
  ];
}

export function lspHints(path: string, language: string): Extension {
  return [inlayPlugin(path, language), signaturePlugin(path, language)];
}
