export function pathToUri(path: string): string {
  const text = path.replace(/\\/g, "/");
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
