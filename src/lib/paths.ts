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

export function pathsEqual(left: string | null | undefined, right: string | null | undefined): boolean {
  if (!left || !right) return false;
  const normalize = (value: string) => value.replace(/[\\/]+/g, "/").replace(/\/$/, "").toLowerCase();
  return normalize(left) === normalize(right);
}
