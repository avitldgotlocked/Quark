import { snippet } from "@codemirror/autocomplete";
import type { Completion, CompletionSource } from "@codemirror/autocomplete";
import { EditorState, type Extension } from "@codemirror/state";
import { hoverTooltip } from "@codemirror/view";
import { lspRequest } from "$lib/api";
import { pathToUri } from "$lib/lsp/uri";
import { lspHints } from "./hints";

type CompletionItem = {
  label?: string;
  insertText?: string;
  insertTextFormat?: number;
  detail?: string;
  textEdit?: { newText?: string; range?: { start?: { character?: number } } };
};

export function lspExtension(path: string, language: string | null): Extension {
  if (!language) return [];
  return [
    hoverTooltip((view, position) => hover(view.state.doc, path, language, position)),
    EditorState.languageData.of(() => [{ autocomplete: lspCompletion(path, language) }]),
    lspHints(path, language),
  ];
}

function lspCompletion(path: string, language: string): CompletionSource {
  return async (context) => {
    const word = context.matchBefore(/[\w.]+/);
    if (!word || (word.from === word.to && !context.explicit)) return null;
    const line = context.state.doc.lineAt(context.pos);
    const result = await lspRequest(language, "textDocument/completion", {
      textDocument: { uri: pathToUri(path) },
      position: { line: line.number - 1, character: context.pos - line.from },
    });
    const items = completionItems(result);
    if (items.length === 0) return null;
    return {
      from: word.from,
      options: items.map((item) => completionOption(item, line.from, word.from)),
    };
  };
}

function completionOption(item: CompletionItem, lineFrom: number, wordFrom: number): Completion {
  const label = item.label || item.insertText || "";
  const text = item.textEdit?.newText || item.insertText || label;
  const from =
    item.textEdit?.range?.start?.character !== undefined ? lineFrom + item.textEdit.range.start.character : wordFrom;
  const option: Completion = { label, detail: item.detail, type: "text" };
  if (item.insertTextFormat === 2) option.apply = snippet(text);
  else option.apply = text;
  if (from !== wordFrom) option.apply = item.insertTextFormat === 2 ? snippet(text) : text;
  return option;
}

async function hover(
  doc: { lineAt: (position: number) => { number: number; from: number } },
  path: string,
  language: string,
  position: number,
) {
  const line = doc.lineAt(position);
  const result = await lspRequest(language, "textDocument/hover", {
    textDocument: { uri: pathToUri(path) },
    position: { line: line.number - 1, character: position - line.from },
  });
  const text = hoverText(result);
  if (!text) return null;
  return { pos: position, end: position, above: true, create: () => ({ dom: hoverNode(text) }) };
}

function hoverNode(text: string): HTMLElement {
  const node = document.createElement("div");
  node.className = "cm-lsp-hover";
  node.textContent = text;
  return node;
}

function completionItems(result: unknown): CompletionItem[] {
  if (!result) return [];
  if (Array.isArray(result)) return result as CompletionItem[];
  if (typeof result === "object" && result && "items" in result && Array.isArray(result.items)) {
    return result.items as CompletionItem[];
  }
  return [];
}

function hoverText(result: unknown): string {
  if (!result || typeof result !== "object" || !("contents" in result)) return "";
  return markupText((result as { contents: unknown }).contents);
}

export function markupText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map((item) => markupText(item)).filter(Boolean).join("\n");
  if (value && typeof value === "object") {
    if ("value" in value && typeof value.value === "string") return value.value;
    if ("language" in value && "value" in value) return String(value.value ?? "");
  }
  return "";
}
