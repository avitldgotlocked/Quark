export const QUARK_API_VERSION = "1.0.0";

export type Version = { major: number; minor: number; patch: number };

export function parseVersion(input: string): Version | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(input.trim());
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

export function compareVersions(left: Version, right: Version): number {
  if (left.major !== right.major) return left.major - right.major;
  if (left.minor !== right.minor) return left.minor - right.minor;
  return left.patch - right.patch;
}

export function validRange(range: string): boolean {
  const text = range.trim();
  if (text === "*" || text === "x") return true;
  return /^(>=|<=|>|<|\^|~|=)?\s*\d+\.\d+\.\d+$/.test(text);
}

export function satisfiesRange(version: string, range: string): boolean {
  const parsed = parseVersion(version);
  const text = range.trim();
  if (!parsed || !validRange(text)) return false;
  if (text === "*" || text === "x") return true;
  const comparison = /^(>=|<=|>|<|\^|~|=)?\s*(\d+\.\d+\.\d+)$/.exec(text);
  const operator = comparison?.[1] || "=";
  const target = parseVersion(comparison?.[2] ?? "");
  if (!target) return false;
  const order = compareVersions(parsed, target);
  if (operator === "=") return order === 0;
  if (operator === ">") return order > 0;
  if (operator === ">=") return order >= 0;
  if (operator === "<") return order < 0;
  if (operator === "<=") return order <= 0;
  if (operator === "~") return parsed.major === target.major && parsed.minor === target.minor && order >= 0;
  if (target.major > 0) return parsed.major === target.major && order >= 0;
  if (target.minor > 0) return parsed.major === 0 && parsed.minor === target.minor && order >= 0;
  return parsed.major === 0 && parsed.minor === 0 && order === 0;
}
