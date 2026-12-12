import type { LanguageBehavior, Tokenizer } from "$lib/engine/stream";
import type { LanguageContribution } from "./registry";
import { bundledLanguage } from "./builtin";

export type ExtensionLanguage = {
  id: string;
  name: string;
  extensions?: string[];
  filenames?: string[];
  language?: string;
  token?: Tokenizer["token"];
  startState?: Tokenizer["startState"];
  copyState?: Tokenizer["copyState"];
  blankLine?: Tokenizer["blankLine"];
  languageData?: Record<string, unknown>;
  comments?: { line?: string; block?: [string, string] };
  brackets?: [string, string][];
  wordPattern?: RegExp | string;
  indent?: { increase?: RegExp | string; decrease?: RegExp | string };
  folding?: { offSide?: boolean; markers?: { start: RegExp | string; end: RegExp | string } };
  triggerCharacters?: string[];
  htmlTags?: boolean;
};

export function languageContribution(input: ExtensionLanguage): LanguageContribution {
  const id = requiredName(input?.id, "invalid language");
  const name = requiredName(input?.name, "invalid language");
  const extensions = stringList(input?.extensions).map((item) => item.replace(/^\./, ""));
  const filenames = stringList(input?.filenames);
  if (extensions.length === 0 && filenames.length === 0) throw new Error("invalid language");

  if (typeof input.token === "function") {
    const tokenizer: Tokenizer = {
      name,
      token: input.token,
      startState: typeof input.startState === "function" ? input.startState : () => ({}),
    };
    if (typeof input.copyState === "function") tokenizer.copyState = input.copyState;
    if (typeof input.blankLine === "function") tokenizer.blankLine = input.blankLine;
    if (isRecord(input.languageData)) tokenizer.languageData = input.languageData;
    tokenizer.behavior = parseBehavior(input);
    return { id, name, extensions, filenames, tokenizer };
  }

  if (typeof input.language !== "string" || !input.language) {
    throw new Error("language needs a bundled name or a token function");
  }
  const bundled = bundledLanguage(input.language);
  if (!bundled) throw new Error(`language is not bundled: ${input.language}`);
  const behavior = parseBehavior(input);
  const tokenizer = bundled.tokenizer
    ? { ...bundled.tokenizer, behavior: { ...bundled.tokenizer.behavior, ...behavior } }
    : null;
  return { id, name, extensions, filenames, tokenizer };
}

function parseBehavior(input: ExtensionLanguage): LanguageBehavior {
  const behavior: LanguageBehavior = {};
  if (input.comments && typeof input.comments === "object") {
    const line = typeof input.comments.line === "string" ? input.comments.line : undefined;
    const block = Array.isArray(input.comments.block) && input.comments.block.length === 2 ? input.comments.block : undefined;
    if (line || block) behavior.comments = { line, block: block as [string, string] | undefined };
  }
  if (Array.isArray(input.brackets)) {
    const pairs = input.brackets.filter((pair): pair is [string, string] => Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string" && typeof pair[1] === "string");
    if (pairs.length > 0) behavior.brackets = pairs;
  }
  const word = asRegExp(input.wordPattern);
  if (word) behavior.wordPattern = word;
  if (input.indent && typeof input.indent === "object") {
    const increase = asRegExp(input.indent.increase);
    const decrease = asRegExp(input.indent.decrease);
    if (increase || decrease) behavior.indent = { increase, decrease };
  }
  if (input.folding && typeof input.folding === "object") {
    const start = asRegExp(input.folding.markers?.start);
    const end = asRegExp(input.folding.markers?.end);
    behavior.folding = {
      offSide: input.folding.offSide !== false,
      markers: start && end ? { start, end } : undefined,
    };
  }
  if (Array.isArray(input.triggerCharacters)) {
    behavior.triggerCharacters = input.triggerCharacters.filter((item) => typeof item === "string" && item.length === 1);
  }
  if (input.htmlTags === true) behavior.htmlTags = true;
  return behavior;
}

function asRegExp(value: unknown): RegExp | undefined {
  if (value instanceof RegExp) return value;
  if (typeof value !== "string" || !value) return undefined;
  try {
    return new RegExp(value);
  } catch {
    return undefined;
  }
}

function requiredName(value: unknown, message: string): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 80) throw new Error(message);
  return value.trim();
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
