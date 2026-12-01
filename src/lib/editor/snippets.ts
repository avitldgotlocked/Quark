import { snippetCompletion, type Completion, type CompletionSource } from "@codemirror/autocomplete";
import { EditorState, Facet, type Extension } from "@codemirror/state";

export const sharedSnippets: Completion[] = [
  snippetCompletion("function ${name}(${params}) {\n\t${}\n}", { label: "function", type: "keyword" }),
  snippetCompletion("if (${condition}) {\n\t${}\n}", { label: "if", type: "keyword" }),
  snippetCompletion("for (let ${index} = 0; ${index} < ${limit}; ${index}++) {\n\t${}\n}", {
    label: "for",
    type: "keyword",
  }),
  snippetCompletion("console.log(${});", { label: "log", type: "function" }),
];

export const snippetLanguage = Facet.define<string, string>({
  combine: (values) => values[values.length - 1] ?? "",
});

let extraSnippets: { language: string; completion: Completion }[] = [];

export function extraSnippetCount() {
  return extraSnippets.length;
}

export function setExtraSnippets(items: { language: string; label: string; template: string }[]) {
  extraSnippets = items
    .filter((item) => item.language && item.label && item.template)
    .map((item) => ({
      language: item.language,
      completion: snippetCompletion(item.template, { label: item.label, type: "snippet" }),
    }));
}

const snippetSource: CompletionSource = (context) => {
  const word = context.matchBefore(/\w*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;
  const language = context.state.facet(snippetLanguage);
  const extras = extraSnippets
    .filter((item) => item.language === language)
    .map((item) => item.completion);
  const options = [...sharedSnippets, ...extras].filter((snippet) => snippet.label.startsWith(word.text));
  return options.length ? { from: word.from, options } : null;
};

export function snippetExtension(): Extension {
  return EditorState.languageData.of(() => [{ autocomplete: snippetSource }]);
}
