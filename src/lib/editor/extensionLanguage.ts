import { StreamLanguage, type StreamParser } from "@codemirror/language";
import type { LanguageContribution } from "./registry";
import { bundledLanguage } from "./builtin";

export type ExtensionLanguage = {
  id: string;
  name: string;
  extensions?: string[];
  filenames?: string[];
  language?: string;
  token?: StreamParser<unknown>["token"];
  startState?: StreamParser<unknown>["startState"];
  copyState?: StreamParser<unknown>["copyState"];
  blankLine?: StreamParser<unknown>["blankLine"];
  languageData?: Record<string, unknown>;
};

export function languageContribution(input: ExtensionLanguage): LanguageContribution {
  const id = requiredName(input?.id, "invalid language");
  const name = requiredName(input?.name, "invalid language");
  const extensions = stringList(input?.extensions).map((item) => item.replace(/^\./, ""));
  const filenames = stringList(input?.filenames);
  if (extensions.length === 0 && filenames.length === 0) throw new Error("invalid language");

  if (typeof input.token === "function") {
    const spec: StreamParser<unknown> = {
      name,
      token: input.token,
      startState: typeof input.startState === "function" ? input.startState : () => ({}),
    };
    if (typeof input.copyState === "function") spec.copyState = input.copyState;
    if (typeof input.blankLine === "function") spec.blankLine = input.blankLine;
    if (isRecord(input.languageData)) spec.languageData = input.languageData;
    return { id, name, extensions, filenames, load: () => StreamLanguage.define(spec) };
  }

  if (typeof input.language !== "string" || !input.language) {
    throw new Error("language needs a bundled name or a token function");
  }
  const bundled = bundledLanguage(input.language);
  if (!bundled) throw new Error(`language is not bundled: ${input.language}`);
  return { id, name, extensions, filenames, load: bundled.load };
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
