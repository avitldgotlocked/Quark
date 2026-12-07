export function validateEntryName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Name is required";
  if (trimmed === "." || trimmed === "..") return "Name is not allowed";
  if (/[\\/]/.test(trimmed)) return "Name cannot include a path separator";
  return null;
}

export function joinPath(parent: string, name: string): string {
  const separator = parent.includes("\\") ? "\\" : "/";
  return parent.endsWith(separator) ? `${parent}${name}` : `${parent}${separator}${name}`;
}

export function directoryName(path: string): string {
  const index = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  if (index <= 0) return path;
  return path.slice(0, index);
}

export function isInside(root: string, path: string): boolean {
  const normalize = (value: string) => value.replace(/[\\/]+/g, "/").replace(/\/$/, "").toLowerCase();
  const base = normalize(root);
  const target = normalize(path);
  return target === base || target.startsWith(`${base}/`);
}

export function fileName(path: string): string {
  const parts = path.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export function isExternalHref(href: string): boolean {
  const raw = href.trim();
  return /^(https?:|mailto:)/i.test(raw) || raw.startsWith("//");
}

export function resolveDocumentLink(fromFile: string, href: string, workspace: string | null): string | null {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("#") || isExternalHref(trimmed)) return null;
  const pathPart = trimmed.split("#")[0]?.split("?")[0] ?? "";
  if (!pathPart || (/^[a-z][a-z0-9+.-]*:/i.test(pathPart) && !pathPart.toLowerCase().startsWith("file:"))) return null;
  let decoded = pathPart;
  try {
    decoded = decodeURIComponent(pathPart);
  } catch {
    return null;
  }
  const target = fileUrlToPath(decoded) ?? decoded;
  if (isAbsoluteFilePath(target)) return withSeparator(fromFile, target);
  const root = target.startsWith("/") || target.startsWith("\\") ? workspace ?? directoryName(fromFile) : directoryName(fromFile);
  const relative = target.replace(/^[/\\]+/, "");
  return withSeparator(root, joinRelative(root, relative));
}

function fileUrlToPath(value: string): string | null {
  if (!value.toLowerCase().startsWith("file:")) return null;
  const rest = value.replace(/^file:\/*/i, "");
  if (/^[a-zA-Z]:/.test(rest)) return rest;
  return `/${rest}`;
}

function isAbsoluteFilePath(path: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(path) || path.startsWith("\\\\");
}

function joinRelative(base: string, relative: string): string {
  const separator = base.includes("\\") ? "\\" : "/";
  const parts = base.split(/[/\\]/);
  const rooted = parts[0] === "";
  const stack = parts.filter((part, index) => part.length > 0 || (index === 0 && rooted));
  for (const part of relative.split(/[/\\]/)) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (stack.length > 1) stack.pop();
      continue;
    }
    stack.push(part);
  }
  return stack.join(separator);
}

function withSeparator(sample: string, path: string): string {
  const separator = sample.includes("\\") ? "\\" : "/";
  return path.replace(/[/\\]/g, separator);
}

export function pathsEqual(left: string | null | undefined, right: string | null | undefined): boolean {
  if (!left || !right) return false;
  const normalize = (value: string) => value.replace(/[\\/]+/g, "/").replace(/\/$/, "").toLowerCase();
  return normalize(left) === normalize(right);
}
