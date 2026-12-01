export type EditorConfigValues = {
  indentStyle: string | null;
  indentSize: number | null;
  tabWidth: number | null;
};

export function indentOverride(
  settings: { tabSize: number },
  config: EditorConfigValues | null,
): { tabSize: number; useTabs: boolean } {
  if (!config) return { tabSize: settings.tabSize, useTabs: false };
  const requested = config.indentSize ?? config.tabWidth ?? settings.tabSize;
  const tabSize = requested >= 1 && requested <= 8 ? requested : settings.tabSize;
  return { tabSize, useTabs: config.indentStyle === "tab" };
}
