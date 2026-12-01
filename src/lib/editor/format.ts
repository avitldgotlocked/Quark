import type { Plugin } from "prettier";
import * as prettier from "prettier/standalone";
import * as babel from "prettier/plugins/babel";
import * as estree from "prettier/plugins/estree";
import * as typescript from "prettier/plugins/typescript";
import * as html from "prettier/plugins/html";
import * as postcss from "prettier/plugins/postcss";
import * as markdown from "prettier/plugins/markdown";

const plugins = [babel, estree, typescript, html, postcss, markdown] as Plugin[];

const PARSER_BY_LANGUAGE: Record<string, string> = {
  javascript: "babel",
  jsx: "babel",
  typescript: "typescript",
  tsx: "typescript",
  json: "json",
  html: "html",
  css: "css",
  markdown: "markdown",
};

export async function formatWithPrettier(languageId: string, source: string): Promise<string> {
  const parser = PARSER_BY_LANGUAGE[languageId];
  if (!parser) {
    throw new Error(`No formatter for ${languageId}`);
  }
  return prettier.format(source, {
    parser,
    plugins,
    endOfLine: "lf",
  });
}
