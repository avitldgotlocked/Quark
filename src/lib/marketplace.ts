import { QUARK_API_VERSION, compareVersions, parseVersion, satisfiesRange } from "$lib/extension/semver";

export type MarketplaceAction = "install" | "update" | "uninstall";

const CATALOGUE_HOST = "extensions.quarkcode.xyz";

export function marketplaceAction(installed: string | null, remote: string): MarketplaceAction {
  if (!installed) return "install";
  const local = parseVersion(installed);
  const catalogue = parseVersion(remote);
  if (!local || !catalogue) return "uninstall";
  if (compareVersions(catalogue, local) > 0) return "update";
  return "uninstall";
}

export function engineProblem(range: string): string | null {
  const text = range.trim() || "*";
  if (satisfiesRange(QUARK_API_VERSION, text)) return null;
  return `This extension needs Quark API ${text}`;
}

export function catalogueImage(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && parsed.hostname === CATALOGUE_HOST) return url;
  } catch {
    return null;
  }
  return null;
}
