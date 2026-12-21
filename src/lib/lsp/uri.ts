const SAFE = /[A-Za-z0-9\-._~/:]/;

function encodePath(text: string): string {
  let out = "";
  for (const char of text) {
    if (SAFE.test(char)) {
      out += char;
      continue;
    }
    for (const byte of new TextEncoder().encode(char)) out += `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return out;
}

export function pathToUri(path: string): string {
  const text = encodePath(path.replace(/\\/g, "/"));
  if (text.startsWith("//")) return `file:${text}`;
  if (text.startsWith("/")) return `file://${text}`;
  return `file:///${text}`;
}

export function uriToPath(uri: string): string {
  let rest = uri.replace(/^file:\/\//, "");
  try {
    rest = decodeURIComponent(rest);
  } catch {
    // An incomplete escape stays in the path so the caller can still show it.
  }
  if (rest.length > 2 && rest[0] === "/" && rest[2] === ":") rest = rest.slice(1);
  return rest;
}
