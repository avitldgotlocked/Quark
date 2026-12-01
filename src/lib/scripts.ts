const SCRIPT_NAME = /^[A-Za-z0-9:_-]+$/;

export function packageScripts(source: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== "object" || !("scripts" in parsed)) return [];
  const scripts = (parsed as { scripts?: unknown }).scripts;
  if (!scripts || typeof scripts !== "object") return [];
  return Object.entries(scripts)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string" && SCRIPT_NAME.test(entry[0]))
    .map(([name]) => name)
    .sort();
}

export function scriptCommand(name: string, platform: "windows" | "unix"): string | null {
  if (!SCRIPT_NAME.test(name)) return null;
  const npm = platform === "windows" ? "npm.cmd" : "npm";
  return `${npm} run -- ${name}`;
}
