export const INSPECT_CHORDS = new Set(["Ctrl+Shift+I", "Ctrl+Shift+J", "Ctrl+Shift+C"]);

export const defaultBindings: Record<string, string> = {
  "file.save": "Ctrl+S",
  "file.quickOpen": "Ctrl+P",
  "edit.find": "Ctrl+F",
  "edit.replace": "Ctrl+H",
  "edit.goto": "Ctrl+G",
  "edit.format": "Shift+Alt+F",
  "edit.comment": "Ctrl+/",
  "edit.moveUp": "Alt+ArrowUp",
  "edit.moveDown": "Alt+ArrowDown",
  "edit.findNext": "F3",
  "edit.findPrevious": "Shift+F3",
  "edit.selectNext": "Ctrl+D",
  "edit.symbols": "Ctrl+Shift+O",
  "edit.workspaceSymbols": "Ctrl+T",
  "debug.start": "F5",
  "debug.breakpoint": "F9",
  "debug.stepOver": "F10",
  "debug.stepIn": "F11",
  "debug.stepOut": "Shift+F11",
  "debug.stop": "Shift+F5",
  "edit.definition": "F12",
  "edit.references": "Shift+F12",
  "edit.rename": "F2",
  "edit.quickFix": "Ctrl+.",
  "edit.fold": "Ctrl+Shift+[",
  "edit.unfold": "Ctrl+Shift+]",
  "edit.foldAll": "Ctrl+Alt+[",
  "edit.unfoldAll": "Ctrl+Alt+]",
  "edit.complete": "Ctrl+Space",
  "edit.deleteLine": "Ctrl+Shift+K",
  "edit.copyLineUp": "Shift+Alt+ArrowUp",
  "edit.copyLineDown": "Shift+Alt+ArrowDown",
  "edit.insertLineBelow": "Ctrl+Enter",
  "edit.insertLineAbove": "Ctrl+Shift+Enter",
  "edit.addCursorAbove": "Ctrl+Alt+ArrowUp",
  "edit.addCursorBelow": "Ctrl+Alt+ArrowDown",
  "edit.selectAllOccurrences": "Ctrl+Shift+L",
  "edit.selectLine": "Ctrl+L",
  "edit.expandSelection": "Shift+Alt+ArrowRight",
  "edit.shrinkSelection": "Shift+Alt+ArrowLeft",
  "edit.jumpToBracket": "Ctrl+Shift+\\",
  "edit.joinLines": "Ctrl+J",
  "edit.cursorUndo": "Ctrl+U",
  "edit.scrollLineUp": "Ctrl+ArrowUp",
  "edit.scrollLineDown": "Ctrl+ArrowDown",
  "edit.indent": "Ctrl+]",
  "edit.outdent": "Ctrl+[",
  "view.palette": "Ctrl+Shift+P",
};

export const editorCommands = new Set([
  "edit.find",
  "edit.replace",
  "edit.goto",
  "edit.comment",
  "edit.moveUp",
  "edit.moveDown",
  "edit.findNext",
  "edit.findPrevious",
  "edit.selectNext",
  "edit.fold",
  "edit.unfold",
  "edit.foldAll",
  "edit.unfoldAll",
  "edit.complete",
  "edit.deleteLine",
  "edit.copyLineUp",
  "edit.copyLineDown",
  "edit.insertLineBelow",
  "edit.insertLineAbove",
  "edit.addCursorAbove",
  "edit.addCursorBelow",
  "edit.selectAllOccurrences",
  "edit.selectLine",
  "edit.expandSelection",
  "edit.shrinkSelection",
  "edit.jumpToBracket",
  "edit.joinLines",
  "edit.cursorUndo",
  "edit.scrollLineUp",
  "edit.scrollLineDown",
  "edit.indent",
  "edit.outdent",
]);

const KEY_NAMES = /^(F\d{1,2}|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Enter|Escape|Tab|Backspace|Delete|Home|End|PageUp|PageDown|Space|[A-Za-z0-9.,/;'`\[\]\\=\-])$/;

export function normalizeChord(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const parts = value.split("+").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > 4) return null;
  let ctrl = false;
  let shift = false;
  let alt = false;
  let key = "";
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === "ctrl" || lower === "mod" || lower === "cmd" || lower === "meta") {
      if (ctrl) return null;
      ctrl = true;
    } else if (lower === "shift") {
      if (shift) return null;
      shift = true;
    } else if (lower === "alt") {
      if (alt) return null;
      alt = true;
    } else if (!key && KEY_NAMES.test(part.length === 1 ? part : canonicalKey(part))) {
      key = canonicalKey(part);
    } else {
      return null;
    }
  }
  if (!key) return null;
  const chord = [...(ctrl ? ["Ctrl"] : []), ...(shift ? ["Shift"] : []), ...(alt ? ["Alt"] : []), key].join("+");
  if (INSPECT_CHORDS.has(chord)) return null;
  return chord;
}

export function eventChord(event: KeyboardEvent, allowRepeat = false): string | null {
  if (event.repeat && !allowRepeat) return null;
  const key = eventKey(event);
  if (!key) return null;
  return normalizeChord(
    [...(event.ctrlKey || event.metaKey ? ["Ctrl"] : []), ...(event.shiftKey ? ["Shift"] : []), ...(event.altKey ? ["Alt"] : []), key].join("+"),
  );
}

export function resolveBindings(
  overrides: Record<string, string>,
  extensionBindings: { command: string; key: string }[] = [],
): Record<string, string> {
  const byChord = new Map<string, string>();
  const assign = (command: string, chord: string) => {
    for (const [existing, owner] of byChord) {
      if (owner === command) byChord.delete(existing);
    }
    byChord.set(chord, command);
  };
  for (const [command, chord] of Object.entries(defaultBindings)) assign(command, normalizeChord(chord) ?? chord);
  for (const binding of extensionBindings) {
    const chord = normalizeChord(binding.key);
    if (chord) assign(binding.command, chord);
  }
  for (const [command, chord] of Object.entries(overrides)) {
    const normalized = normalizeChord(chord);
    if (normalized && defaultBindings[command]) assign(command, normalized);
  }
  const resolved: Record<string, string> = {};
  for (const [chord, command] of byChord) resolved[command] = chord;
  return resolved;
}

let extensionBindings: { command: string; key: string }[] = [];

export function setExtensionBindings(items: { command: string; key: string }[]) {
  extensionBindings = items;
}

export function currentExtensionBindings() {
  return extensionBindings;
}

export function commandForChord(resolved: Record<string, string>, chord: string): string | null {
  for (const [command, bound] of Object.entries(resolved)) {
    if (bound === chord) return command;
  }
  return null;
}

function canonicalKey(part: string): string {
  const lower = part.toLowerCase();
  if (lower === "space") return "Space";
  if (/^f\d{1,2}$/.test(lower)) return lower.toUpperCase();
  if (lower === "arrowup") return "ArrowUp";
  if (lower === "arrowdown") return "ArrowDown";
  if (lower === "arrowleft") return "ArrowLeft";
  if (lower === "arrowright") return "ArrowRight";
  if (lower === "up") return "ArrowUp";
  if (lower === "down") return "ArrowDown";
  if (lower === "left") return "ArrowLeft";
  if (lower === "right") return "ArrowRight";
  if (part.length === 1) return part.length === 1 && /[a-z]/i.test(part) ? part.toUpperCase() : part;
  return part;
}

function eventKey(event: KeyboardEvent): string | null {
  if (event.key === " ") return "Space";
  if (event.key === "Dead") return null;
  if (/^F\d{1,2}$/.test(event.key) || event.key.startsWith("Arrow") || ["Enter", "Escape", "Tab", "Backspace", "Delete", "Home", "End", "PageUp", "PageDown"].includes(event.key)) {
    return event.key;
  }
  if ((event.ctrlKey || event.metaKey || event.altKey) && CODE_KEYS[event.code]) return CODE_KEYS[event.code] ?? null;
  if (event.key.length === 1) return /[a-z]/i.test(event.key) ? event.key.toUpperCase() : event.key;
  return null;
}

const CODE_KEYS: Record<string, string> = {
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Slash: "/",
  Period: ".",
  Comma: ",",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
};
