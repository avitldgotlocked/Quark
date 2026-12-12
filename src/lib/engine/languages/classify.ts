export function classifyIdent(source: string, pos: number, word: string, macros = false): string {
  if (macros && source[pos] === "!") return "attribute";
  let index = pos;
  while (source[index] === " " || source[index] === "\t") index += 1;
  if (source[index] === "(") return "function";
  if (/^[A-Z]/.test(word)) return "type";
  return "variableName";
}
