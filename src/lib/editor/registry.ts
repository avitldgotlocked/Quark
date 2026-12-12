import type { Tokenizer } from "$lib/engine/stream";
import type { ThemeColors } from "$lib/theme";

/**
 * Extensions add languages, formatters, and commands.
 * A later registration overrides an earlier one for the same file extension,
 * language id, or command id.
 *
 * registerExtension({
 *   id: "my-lang",
 *   languages: [{ id: "toml", name: "TOML", extensions: ["toml"], tokenizer: null }],
 * });
 */
export type CommandContext = {
  path: string | null;
  languageId: string | null;
  getContent: () => string;
  setContent: (next: string) => void;
};

export type LanguageContribution = {
  id: string;
  name: string;
  extensions: string[];
  filenames?: string[];
  tokenizer: Tokenizer | null;
};

export type FormatterContribution = {
  languageId: string;
  format: (source: string) => Promise<string>;
  formatLine?: (line: string, previous: string) => string | Promise<string>;
};

export type CommandContribution = {
  id: string;
  title: string;
  run: (ctx: CommandContext) => void | Promise<void>;
};

export type EditorExtension = {
  id: string;
  languages?: LanguageContribution[];
  formatters?: FormatterContribution[];
  commands?: CommandContribution[];
  themes?: ThemeColors[];
};

export type EditorRegistry = {
  register: (extension: EditorExtension) => void;
  unregister: (id: string) => void;
  languageForPath: (path: string) => LanguageContribution | null;
  languageById: (id: string) => LanguageContribution | null;
  removeCommand: (extensionId: string, commandId: string) => void;
  removeFormatter: (extensionId: string, languageId: string) => void;
  removeLanguage: (extensionId: string, languageId: string) => void;
  removeTheme: (extensionId: string, themeId: string) => void;
  formatterFor: (languageId: string) => FormatterContribution | null;
  listCommands: () => CommandContribution[];
  commandById: (id: string) => CommandContribution | null;
  listThemes: () => ThemeColors[];
  themeById: (id: string) => ThemeColors | null;
};

export function createRegistry(): EditorRegistry {
  const extensions = new Map<string, EditorExtension>();
  let languagesByExt = new Map<string, LanguageContribution>();
  let languagesById = new Map<string, LanguageContribution>();
  let formattersByLang = new Map<string, FormatterContribution>();
  let commandsById = new Map<string, CommandContribution>();
  let themesById = new Map<string, ThemeColors>();

  function rebuild() {
    languagesByExt = new Map();
    languagesById = new Map();
    formattersByLang = new Map();
    commandsById = new Map();
    themesById = new Map();
    for (const extension of extensions.values()) {
      for (const language of extension.languages ?? []) {
        languagesById.set(language.id, language);
        for (const fileExt of language.extensions) {
          languagesByExt.set(fileExt.toLowerCase().replace(/^\./, ""), language);
        }
        for (const name of language.filenames ?? []) {
          languagesByExt.set(`name:${name.toLowerCase()}`, language);
        }
      }
      for (const formatter of extension.formatters ?? []) {
        formattersByLang.set(formatter.languageId, formatter);
      }
      for (const command of extension.commands ?? []) {
        commandsById.set(command.id, command);
      }
      for (const theme of extension.themes ?? []) {
        themesById.set(theme.id, theme);
      }
    }
  }

  return {
    register(extension) {
      const existing = extensions.get(extension.id);
      extensions.set(
        extension.id,
        existing
          ? {
              id: extension.id,
              languages: [...(existing.languages ?? []), ...(extension.languages ?? [])],
              formatters: [...(existing.formatters ?? []), ...(extension.formatters ?? [])],
              commands: [...(existing.commands ?? []), ...(extension.commands ?? [])],
              themes: [...(existing.themes ?? []), ...(extension.themes ?? [])],
            }
          : extension,
      );
      rebuild();
    },
    unregister(id) {
      extensions.delete(id);
      rebuild();
    },
    removeCommand(extensionId, commandId) {
      edit(extensions, extensionId, (extension) => {
        extension.commands = (extension.commands ?? []).filter((command) => command.id !== commandId);
      });
      rebuild();
    },
    removeFormatter(extensionId, languageId) {
      edit(extensions, extensionId, (extension) => {
        extension.formatters = (extension.formatters ?? []).filter((formatter) => formatter.languageId !== languageId);
      });
      rebuild();
    },
    removeLanguage(extensionId, languageId) {
      edit(extensions, extensionId, (extension) => {
        extension.languages = (extension.languages ?? []).filter((language) => language.id !== languageId);
      });
      rebuild();
    },
    removeTheme(extensionId, themeId) {
      edit(extensions, extensionId, (extension) => {
        extension.themes = (extension.themes ?? []).filter((theme) => theme.id !== themeId);
      });
      rebuild();
    },
    languageForPath(path) {
      const base = path.split(/[/\\]/).pop() ?? path;
      const named = languagesByExt.get(`name:${base.toLowerCase()}`);
      if (named) return named;
      const dot = base.lastIndexOf(".");
      if (dot <= 0) return null;
      return languagesByExt.get(base.slice(dot + 1).toLowerCase()) ?? null;
    },
    languageById(id) {
      return languagesById.get(id) ?? null;
    },
    formatterFor(languageId) {
      return formattersByLang.get(languageId) ?? null;
    },
    listCommands() {
      return [...commandsById.values()];
    },
    commandById(id) {
      return commandsById.get(id) ?? null;
    },
    listThemes() {
      return [...themesById.values()];
    },
    themeById(id) {
      return themesById.get(id) ?? null;
    },
  };
}

const shared = createRegistry();

export function registerExtension(extension: EditorExtension) {
  shared.register(extension);
}

export function languageForPath(path: string) {
  return shared.languageForPath(path);
}

export function languageById(id: string) {
  return shared.languageById(id);
}

export function removeCommand(extensionId: string, commandId: string) {
  shared.removeCommand(extensionId, commandId);
}

export function removeFormatter(extensionId: string, languageId: string) {
  shared.removeFormatter(extensionId, languageId);
}

export function removeLanguage(extensionId: string, languageId: string) {
  shared.removeLanguage(extensionId, languageId);
}

export function removeTheme(extensionId: string, themeId: string) {
  shared.removeTheme(extensionId, themeId);
}

function edit(
  extensions: Map<string, EditorExtension>,
  id: string,
  change: (extension: EditorExtension) => void,
) {
  const existing = extensions.get(id);
  if (!existing) return;
  change(existing);
}

export function formatterFor(languageId: string) {
  return shared.formatterFor(languageId);
}

export function listCommands() {
  return shared.listCommands();
}

export function commandById(id: string) {
  return shared.commandById(id);
}

export function unregisterExtension(id: string) {
  shared.unregister(id);
}

export function listThemes() {
  return shared.listThemes();
}

export function themeById(id: string) {
  return shared.themeById(id);
}
