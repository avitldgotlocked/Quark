import { engineSnippets, setEngineSnippets, type Snippet } from "$lib/engine/snippets";

export function extraSnippetCount() {
  return engineSnippets().length;
}

export function setExtraSnippets(items: Snippet[]) {
  setEngineSnippets(items);
}
