export type Snippet = { language: string; label: string; template: string };

const scriptSnippets: Snippet[] = ["javascript", "jsx", "typescript", "tsx"].flatMap((language) => [
  { language, label: "function", template: "function ${name}(${params}) {\n\t${}\n}" },
  { language, label: "if", template: "if (${condition}) {\n\t${}\n}" },
  { language, label: "for", template: "for (let ${index} = 0; ${index} < ${limit}; ${index}++) {\n\t${}\n}" },
  { language, label: "log", template: "console.log(${});" },
]);

const rustSnippets: Snippet[] = [
  { language: "rust", label: "fn", template: "fn ${name}() {\n    ${}\n}" },
  { language: "rust", label: "println", template: "println!(\"${}\");" },
  { language: "rust", label: "struct", template: "struct ${Name} {\n    ${}\n}" },
];

export const sharedSnippets: Snippet[] = [...scriptSnippets, ...rustSnippets];

let extraSnippets: Snippet[] = [];

export function setEngineSnippets(items: Snippet[]) {
  extraSnippets = items.filter((item) => item.language && item.label && item.template);
}

export function engineSnippets(): Snippet[] {
  return extraSnippets;
}

export function snippetsFor(languageId: string): Snippet[] {
  return [...sharedSnippets, ...extraSnippets].filter((item) => item.language === languageId || item.language === "*");
}

export function expandTemplate(template: string): { text: string; cursor: number; stops: number[] } {
  const stops: number[] = [];
  let out = "";
  let last = 0;
  for (const match of template.matchAll(/\$\{([^}]*)\}/g)) {
    const index = match.index ?? 0;
    out += template.slice(last, index);
    const body = match[1] ?? "";
    const colon = body.indexOf(":");
    stops.push(out.length);
    out += colon >= 0 ? body.slice(colon + 1) : "";
    last = index + match[0].length;
  }
  out += template.slice(last);
  if (stops.length === 0 || stops[stops.length - 1] !== out.length) stops.push(out.length);
  return { text: out, cursor: stops[0] ?? out.length, stops };
}
