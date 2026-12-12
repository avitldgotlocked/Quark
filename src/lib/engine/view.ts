import expandAbbreviation from "emmet";
import { lspRequest } from "$lib/api";
import { commandForChord, editorCommands, eventChord } from "$lib/keybindings";
import { pathToUri } from "$lib/lsp/uri";
import { diagnosticsFromReport, mergeDiagnostics, type ReportedDiagnostic } from "./diagnostics";
import { Document } from "./document";
import {
  autoClose,
  commonEdit,
  enterEdit,
  foldableLines,
  hasNestedLine,
  htmlClosingTag,
  indentUnit,
  markerFold,
  matchBracket,
  reindentLine,
  reindentPaste,
  selectedLines,
  shiftFolds,
  toggleCommentText,
  type FoldRange,
} from "./edit";
import { History } from "./history";
import { jsonDiagnostics } from "./languages/json";
import { tokenizerFor } from "./languages";
import {
  acceptCompletion,
  completionFromLsp,
  completionProvidersFor,
  diagnosticProvidersFor,
  foldProvidersFor,
  hoverProvidersFor,
  inlayProvidersFor,
  rankCompletions,
  semanticProvidersFor,
  signatureProvidersFor,
  wordAt,
  type CompletionItem,
  type Diagnostic,
} from "./providers";
import {
  nextMatch,
  previousMatch,
  queryError,
  replaceAll,
  replaceOne,
  searchMatches,
  type SearchQuery,
} from "./search";
import {
  addRange,
  moveByCharacter,
  moveByWord,
  moveToDocumentEdge,
  moveToLineEdge,
  moveVertical,
  primaryRange,
  rangeEdges,
  rectangularSelection,
  selectAll,
  selectLine,
  selectionOf,
  selectionText,
  selectWord,
  type Selection,
} from "./selection";
import { expandTemplate, snippetsFor } from "./snippets";
import { colorsInCss, formatColor, hsvToRgb, parseColor, rgbToHsv, rgbaCss, type ColorForm, type ParsedColor } from "./color";
import { behaviorOf, copyTokenState, startTokenState, tokenizeLine, type LanguageBehavior, type TokenSpan, type TokenState, type Tokenizer } from "./stream";
import { columnOf, stepBackward } from "./text";
import { viewportFromHeights } from "./viewport";

export type EngineTheme = {
  editorBackground: string;
  editorForeground: string;
  muted: string;
  panel: string;
  border: string;
  accent: string;
  hover: string;
  text: string;
  error: string;
  dirty: string;
  selection: string;
  gutter: string;
  dark: boolean;
};

export type EngineOptions = {
  path: string;
  languageId: string;
  serverLanguage: string | null;
  tokenizer: Tokenizer | null;
  bindings: Record<string, string>;
  blame: string;
  fontSize: number;
  fontFamily: string;
  tabSize: number;
  useTabs: boolean;
  wordWrap: boolean;
  minimap: boolean;
  readOnly: boolean;
  showWhitespace: boolean;
  showRuler: boolean;
  rulerColumn: number;
  theme: EngineTheme;
  diagnostics: readonly ReportedDiagnostic[];
  breakpointLines: readonly number[];
  stoppedLine: number | null;
};

export type EngineHandlers = {
  onChange: (value: string) => void;
  onCursor: (head: number, scrollTop: number, line: number, column: number, firstVisible: number) => void;
  onFocus: () => void;
  onToggleBreakpoint: (line: number) => void;
  onSync?: () => Promise<void> | void;
  formatLine?: (line: string, previous: string) => string | null | Promise<string | null>;
};

export type EngineCursor = "start" | "preserve" | "restore" | "line";

type Fold = { start: number; end: number };
type Listener = [EventTarget, string, EventListener];

const COMMANDS: Record<string, string> = {
  "edit.find": "find",
  "edit.replace": "replace",
  "edit.goto": "gotoLine",
  "edit.comment": "comment",
  "edit.moveUp": "moveUp",
  "edit.moveDown": "moveDown",
  "edit.findNext": "findNext",
  "edit.findPrevious": "findPrevious",
  "edit.selectNext": "selectNext",
  "edit.fold": "fold",
  "edit.unfold": "unfold",
  "edit.foldAll": "foldAll",
  "edit.unfoldAll": "unfoldAll",
  "edit.complete": "complete",
};

export class EngineView {
  readonly root: HTMLElement;
  readonly scrollDOM: HTMLElement;
  private readonly scroller: HTMLElement;
  private readonly space: HTMLElement;
  private readonly windowPane: HTMLElement;
  private readonly input: HTMLTextAreaElement;
  private readonly findBar: HTMLElement;
  private readonly findInput: HTMLInputElement;
  private readonly replaceInput: HTMLInputElement;
  private readonly replaceRow: HTMLElement;
  private readonly gotoInput: HTMLInputElement;
  private readonly gotoRow: HTMLElement;
  private readonly popup: HTMLElement;
  private readonly hover: HTMLElement;
  private readonly signature: HTMLElement;
  private readonly minimap: HTMLCanvasElement;
  private readonly listeners: Listener[] = [];
  private doc: Document;
  private history = new History();
  private selection: Selection = selectionOf(0);
  private options: EngineOptions;
  private handlers: EngineHandlers;
  private goal: number | null = null;
  private query: SearchQuery = { search: "", replace: "", caseSensitive: false, regexp: false, wholeWord: false };
  private folds: Fold[] = [];
  private providedFolds: Fold[] = [];
  private readonly findCount = element("span", "qe-find-count");
  private findWithin: { from: number; to: number } | null = null;
  private snippet: { stops: number[]; index: number } | null = null;
  private snippetNav = false;
  private syncingInput = false;
  private inputLine: { from: number; text: string } | null = null;
  private rectangular = false;
  private rectHold = false;
  private rectAnchorColumn = 0;
  private rectHeadColumn = 0;
  private semantic: { from: number; to: number; type: string }[] = [];
  private bracketDepth = new Map<number, number>();
  private skipBrackets: Uint8Array | null = null;
  private markedLines: number[] = [];
  private currentMatch: { from: number; to: number } | null = null;
  private formatting = false;
  private semanticTimer = 0;
  private heights: number[] = [];
  private states: TokenState[] = [];
  private dirty = 1;
  private composing = false;
  private drag: { mode: "caret" | "rect" | "extend"; line: number; column: number; offset: number } | null = null;
  private completions: CompletionItem[] = [];
  private completionIndex = 0;
  private completionAt = 0;
  private inlays: { offset: number; text: string }[] = [];
  private localDiagnostics: Diagnostic[] = [];
  private hintTimer = 0;
  private hoverTimer = 0;
  private completionTimer = 0;
  private signatureText = "";
  private readonly colorPicker: HTMLElement;
  private readonly colorSv: HTMLElement;
  private readonly colorKnob: HTMLElement;
  private readonly colorHue: HTMLInputElement;
  private readonly colorAlpha: HTMLInputElement;
  private readonly colorText: HTMLInputElement;
  private colorFrom = 0;
  private colorTo = 0;
  private colorForm: ColorForm = { kind: "hex", digits: 6, upper: false };
  private colorHsv = { h: 0, s: 0, v: 0 };
  private colorAlphaValue = 1;
  private colorLabel = "";
  private colorSession = false;
  private colorApplying = false;
  private measuring = false;
  private path = "";
  private typedAt = 0;
  private languageSerial = 0;

  constructor(parent: HTMLElement, text: string, options: EngineOptions, handlers: EngineHandlers) {
    this.options = options;
    this.handlers = handlers;
    this.doc = new Document(text);
    this.path = options.path;
    this.root = element("div", "qe");
    this.findBar = element("div", "quark-find");
    this.findInput = field("Find");
    this.replaceInput = field("Replace");
    this.gotoInput = field("Go to line");
    this.gotoRow = element("div", "quark-find-row");
    this.replaceRow = element("div", "quark-find-row");
    this.scroller = element("div", "qe-scroll");
    this.scrollDOM = this.scroller;
    this.space = element("div", "qe-space");
    this.windowPane = element("div", "qe-window");
    this.input = document.createElement("textarea");
    this.input.className = "qe-input";
    this.input.setAttribute("aria-label", "Editor");
    this.input.setAttribute("aria-multiline", "true");
    this.input.autocomplete = "off";
    this.input.spellcheck = false;
    this.popup = element("div", "qe-popup");
    this.hover = element("div", "qe-hover");
    this.signature = element("div", "qe-signature");
    this.minimap = document.createElement("canvas");
    this.minimap.className = "qe-minimap";
    this.buildFindBar();
    this.space.append(this.windowPane);
    this.scroller.append(this.space, this.input);
    this.popup.hidden = true;
    this.hover.hidden = true;
    this.signature.hidden = true;
    const picker = this.buildColorPicker();
    this.colorPicker = picker.root;
    this.colorSv = picker.sv;
    this.colorKnob = picker.knob;
    this.colorHue = picker.hue;
    this.colorAlpha = picker.alpha;
    this.colorText = picker.text;
    this.root.append(this.findBar, this.scroller, this.minimap, this.popup, this.hover, this.signature, this.colorPicker);
    parent.append(this.root);
    this.listen(this.root, "keydown", (event) => this.onKey(event as KeyboardEvent));
    this.listen(this.input, "input", () => this.onInput());
    this.listen(this.input, "compositionstart", () => {
      this.composing = true;
    });
    this.listen(this.input, "compositionend", (event) => this.onComposition(event as CompositionEvent));
    this.listen(this.input, "paste", (event) => this.onPaste(event as ClipboardEvent));
    this.listen(this.input, "copy", (event) => this.onCopy(event as ClipboardEvent, false));
    this.listen(this.input, "cut", (event) => this.onCopy(event as ClipboardEvent, true));
    this.listen(this.scroller, "scroll", () => {
      this.paint();
      this.report();
      window.clearTimeout(this.semanticTimer);
      this.semanticTimer = window.setTimeout(() => void this.loadSemantic(), 80);
    });
    this.listen(this.scroller, "mousedown", (event) => this.onMouseDown(event as MouseEvent));
    this.listen(window, "mousemove", (event) => this.onMouseMove(event as MouseEvent));
    this.listen(window, "mouseup", () => {
      this.drag = null;
      this.rectHold = false;
    });
    this.listen(this.minimap, "mousedown", (event) => this.onMinimap(event as MouseEvent));
    this.listen(this.input, "focus", () => this.handlers.onFocus());
    this.applyTheme();
    this.resetHeights();
    this.paint();
    this.report();
    this.scheduleLanguage();
  }

  destroy() {
    window.clearTimeout(this.hintTimer);
    window.clearTimeout(this.hoverTimer);
    window.clearTimeout(this.completionTimer);
    window.clearTimeout(this.semanticTimer);
    for (const [target, type, listener] of this.listeners) target.removeEventListener(type, listener);
    this.root.remove();
  }

  focus() {
    this.input.focus();
  }

  setHandlers(handlers: EngineHandlers) {
    this.handlers = handlers;
  }

  setOptions(options: EngineOptions) {
    const retokenize = options.languageId !== this.options.languageId || options.tokenizer !== this.options.tokenizer;
    const remeasure = options.fontSize !== this.options.fontSize || options.wordWrap !== this.options.wordWrap || options.tabSize !== this.options.tabSize;
    this.options = options;
    this.applyTheme();
    if (retokenize) {
      this.states = [];
      this.dirty = 1;
    }
    if (remeasure) this.resetHeights();
    this.paint();
    this.scheduleLanguage();
  }

  setText(text: string, mode: EngineCursor, head: number, scrollTop: number, line: number) {
    const pathChanged = this.path !== this.options.path;
    this.path = this.options.path;
    if (pathChanged || text !== this.doc.toString()) {
      this.doc = new Document(text);
      this.history = new History();
      this.states = [];
      this.dirty = 1;
      this.folds = [];
      this.providedFolds = [];
      this.snippet = null;
      this.semantic = [];
      this.resetHeights();
      if (mode !== "preserve") this.selection = selectionOf(0);
    }
    if (mode === "restore") this.restoreCursor(head, scrollTop);
    else if (mode === "line") this.revealLine(line);
    else if (mode === "start") this.selection = selectionOf(0);
    this.paint();
    this.report();
  }

  revealLine(line: number) {
    const info = this.doc.line(line);
    this.selection = selectionOf(info.from);
    this.scrollTo(info.number);
    this.paint();
    this.focus();
  }

  restoreCursor(head: number, scrollTop: number) {
    const offset = Math.min(Math.max(0, Math.round(head)), this.doc.length);
    this.selection = selectionOf(offset);
    this.scroller.scrollTop = Math.max(0, scrollTop);
    this.paint();
  }

  get state() {
    const doc = this.doc;
    const selection = this.selection;
    return {
      doc: {
        length: doc.length,
        lines: doc.lineCount,
        line: (number: number) => doc.line(number),
        lineAt: (offset: number) => doc.lineAt(offset),
        toString: () => doc.toString(),
        sliceString: (from: number, to: number) => doc.slice(from, to),
      },
      selection: {
        main: primaryRange(selection),
        ranges: selection.ranges,
      },
      sliceDoc: (from: number, to: number) => doc.slice(from, to),
    };
  }

  async perform(action: string) {
    if (action === "undo") this.undo(false);
    else if (action === "redo") this.redo();
    else if (action === "selectAll") this.setSelection(selectAll(this.doc));
    else if (action === "find") this.openFind(false);
    else if (action === "replace") this.openFind(true);
    else if (action === "gotoLine") this.openGoto();
    else if (action === "comment") this.applyLineEdits(toggleCommentText(this.doc, this.selection, this.behavior()));
    else if (action === "duplicate") this.duplicate();
    else if (action === "moveUp") this.moveLines(-1);
    else if (action === "moveDown") this.moveLines(1);
    else if (action === "indent") this.shiftIndent(1);
    else if (action === "outdent") this.shiftIndent(-1);
    else if (action === "findNext") this.find(1);
    else if (action === "findPrevious") this.find(-1);
    else if (action === "selectNext") this.selectNext();
    else if (action === "fold") this.foldAt(this.doc.lineAt(primaryRange(this.selection).head).number);
    else if (action === "unfold") this.unfoldAt(this.doc.lineAt(primaryRange(this.selection).head).number);
    else if (action === "foldAll") this.foldAll();
    else if (action === "unfoldAll") {
      this.folds = [];
      this.resetHeights();
      this.paint();
    } else if (action === "complete") void this.loadCompletions(true);
    else if (action === "cut") await this.copy(true);
    else if (action === "copy") await this.copy(false);
    else if (action === "paste") await this.paste();
    this.focus();
  }

  private buildFindBar() {
    const findRow = element("div", "quark-find-row");
    const caseButton = toggle("case", "Match case");
    const regexButton = toggle("regex", "Use a regular expression");
    const wordButton = toggle("word", "Match whole words");
    const closeButton = iconButton("x", "Close", () => this.closeFind(), "quark-find-close");
    const selectionButton = toggle("scope", "Find in selection");
    findRow.append(
      this.findInput,
      caseButton,
      regexButton,
      wordButton,
      selectionButton,
      iconButton("down", "Find next", () => this.find(1)),
      iconButton("up", "Find previous", () => this.find(-1)),
      this.findCount,
      closeButton,
    );
    this.replaceRow.append(
      this.replaceInput,
      iconButton("replace", "Replace the current match", () => this.replace(false)),
      iconButton("replaceAll", "Replace every match", () => this.replace(true)),
      iconButton("select", "Select every match", () => this.selectMatches()),
    );
    this.gotoRow.classList.add("qe-goto");
    this.gotoRow.hidden = true;
    const go = button("Go", () => this.goToInput());
    go.classList.add("quark-find-text");
    this.gotoRow.append(this.gotoInput, go);
    this.findBar.append(findRow, this.replaceRow, this.gotoRow);
    this.findBar.hidden = true;
    this.listen(this.findBar, "keydown", (event) => this.onFindKey(event as KeyboardEvent));
    const commit = () => {
      this.query = {
        search: this.findInput.value,
        replace: this.replaceInput.value,
        caseSensitive: pressed(caseButton),
        regexp: pressed(regexButton),
        wholeWord: pressed(wordButton),
        within: this.findWithin ?? undefined,
      };
      this.findInput.classList.toggle("is-invalid", queryError(this.query) !== null);
      this.paint();
    };
    this.listen(this.findInput, "input", commit);
    this.listen(this.replaceInput, "input", commit);
    for (const item of [caseButton, regexButton, wordButton]) {
      this.listen(item, "click", () => {
        item.setAttribute("aria-pressed", pressed(item) ? "false" : "true");
        commit();
      });
    }
    this.listen(selectionButton, "click", () => {
      const enabled = !pressed(selectionButton);
      selectionButton.setAttribute("aria-pressed", enabled ? "true" : "false");
      if (enabled) {
        const edges = rangeEdges(primaryRange(this.selection));
        this.findWithin = edges.from === edges.to ? null : { from: edges.from, to: edges.to };
      } else this.findWithin = null;
      commit();
    });
    this.listen(this.gotoInput, "keydown", (event) => {
      const key = event as KeyboardEvent;
      if (key.key === "Enter") {
        key.preventDefault();
        this.goToInput();
      }
    });
  }

  private applyTheme() {
    const theme = this.options.theme;
    this.root.style.setProperty("--qe-bg", theme.editorBackground);
    this.root.style.setProperty("--qe-fg", theme.editorForeground);
    this.root.style.setProperty("--qe-muted", theme.muted);
    this.root.style.setProperty("--qe-panel", theme.panel);
    this.root.style.setProperty("--qe-border", theme.border);
    this.root.style.setProperty("--qe-accent", theme.accent);
    this.root.style.setProperty("--qe-hover", theme.hover);
    this.root.style.setProperty("--qe-text", theme.text);
    this.root.style.setProperty("--qe-error", theme.error);
    this.root.style.setProperty("--qe-dirty", theme.dirty);
    this.root.style.setProperty("--qe-selection", theme.selection);
    this.root.style.setProperty("--qe-gutter", theme.editorBackground);
    const tokens = theme.dark ? DARK_TOKENS : LIGHT_TOKENS;
    for (const [name, value] of Object.entries(tokens)) this.root.style.setProperty(`--qe-${name}`, value);
    this.root.style.tabSize = String(this.options.tabSize);
    this.root.style.fontSize = `${this.options.fontSize}px`;
    this.root.style.fontFamily = this.options.fontFamily;
    this.root.classList.toggle("wrap", this.options.wordWrap);
    this.minimap.hidden = !this.options.minimap;
    this.replaceRow.hidden = this.options.readOnly;
  }

  private listen(target: EventTarget, type: string, listener: EventListener) {
    target.addEventListener(type, listener);
    this.listeners.push([target, type, listener]);
  }

  private lineHeight(): number {
    return Math.max(16, Math.round(this.options.fontSize * 1.5));
  }

  private resetHeights() {
    const height = this.lineHeight();
    this.heights = Array.from({ length: this.doc.lineCount }, () => height);
    this.applyFoldHeights();
  }

  private applyFoldHeights() {
    for (const fold of this.folds) {
      for (let line = fold.start + 1; line <= fold.end && line <= this.heights.length; line += 1) this.heights[line - 1] = 0;
    }
  }

  private hidden(line: number): boolean {
    return this.folds.some((fold) => line > fold.start && line <= fold.end);
  }

  private tokenizer(): Tokenizer | null {
    return this.options.tokenizer ?? tokenizerFor(this.options.languageId);
  }

  private paint() {
    if (this.heights.length !== this.doc.lineCount) this.resetHeights();
    const height = this.scroller.clientHeight || this.lineHeight() * 20;
    const range = viewportFromHeights(this.scroller.scrollTop, height, this.heights, 8);
    const tokenizer = this.tokenizer();
    let state = tokenizer ? this.stateBefore(range.from, tokenizer) : {};
    this.windowPane.replaceChildren();
    const top = this.offsetOf(range.from);
    this.windowPane.style.transform = `translateY(${top}px)`;
    this.space.style.height = `${this.totalHeight()}px`;
    const text = this.doc.toString();
    const marks = this.decorations(text);
    const lines: string[] = [];
    for (let number = 1; number <= this.doc.lineCount; number += 1) lines.push(this.doc.line(number).text);
    for (let number = range.from; number <= range.to; number += 1) {
      if (this.hidden(number)) continue;
      const line = this.doc.line(number);
      const cssLine = cssLanguage(this.options.languageId) || state.mode === "style" || state.mode === "styleAttr";
      let spans: TokenSpan[] = [];
      if (tokenizer) {
        const colored = tokenizeLine(tokenizer, state, line.text);
        spans = colored.spans;
        state = colored.state;
        this.states[number] = copyTokenState(tokenizer, colored.state);
      }
      this.windowPane.append(this.renderRow(line, spans, marks, this.canFold(number, lines), cssLine));
    }
    this.placeCaret();
    this.placeRuler();
    this.paintMinimap();
    this.measure();
    this.repositionColor();
  }

  private stateBefore(line: number, tokenizer: Tokenizer): TokenState {
    if (!this.states[0]) this.states[0] = startTokenState(tokenizer);
    let cursor = 1;
    while (cursor < line) {
      if (!this.states[cursor]) {
        const before = this.states[cursor - 1] ?? startTokenState(tokenizer);
        this.states[cursor] = tokenizeLine(tokenizer, before, this.doc.line(cursor).text).state;
      }
      cursor += 1;
    }
    return this.states[line - 1] ?? startTokenState(tokenizer);
  }

  private decorations(text: string): Diagnostic[] {
    const reported = diagnosticsFromReport(this.doc, this.options.diagnostics);
    const syntax = this.options.languageId === "json" ? jsonDiagnostics(text) : [];
    const marks = mergeDiagnostics(reported, [...syntax, ...this.localDiagnostics]);
    const query = this.query.search ? searchMatches(text, this.query) : [];
    const head = primaryRange(this.selection).head;
    this.currentMatch = query.find((match) => head >= match.from && head <= match.to) ?? null;
    this.showFindCount(query);
    const skip = this.prepareBrackets();
    const bracket = matchBracket(text, head, skip);
    const decorated: Diagnostic[] = marks.map((mark) => ({ ...mark, message: mark.message }));
    for (const match of query) decorated.push({ from: match.from, to: match.to, message: "", severity: "info" });
    if (bracket) {
      decorated.push({ from: bracket.from, to: bracket.from + 1, message: "", severity: "hint" });
      decorated.push({ from: bracket.to, to: bracket.to + 1, message: "", severity: "hint" });
    }
    return decorated;
  }

  private renderRow(line: { number: number; from: number; to: number; text: string }, spans: TokenSpan[], marks: Diagnostic[], nested: boolean, cssLine = false): HTMLElement {
    const row = element("div", "qe-row");
    row.dataset.line = String(line.number);
    if (line.number === this.doc.lineAt(primaryRange(this.selection).head).number) row.classList.add("qe-active");
    if (this.options.stoppedLine === line.number) row.classList.add("qe-debug");
    const gutter = element("div", "qe-gutter");
    const folded = this.folds.some((item) => item.start === line.number);
    const fold = document.createElement("button");
    fold.type = "button";
    fold.className = folded || nested ? "qe-fold" : "qe-fold is-empty";
    fold.textContent = folded ? "▸" : nested ? "▾" : "";
    fold.dataset.fold = String(line.number);
    const point = document.createElement("button");
    point.type = "button";
    point.className = "qe-bp";
    point.dataset.breakpoint = String(line.number);
    if (this.options.breakpointLines.includes(line.number)) point.classList.add("is-set");
    const number = element("span", "qe-ln");
    number.textContent = String(line.number);
    gutter.append(fold, point, number);
    const code = element("div", "qe-code");
    const guides = guideCount(line.text, this.options.tabSize);
    for (let index = 0; index < guides; index += 1) code.append(element("span", "qe-guide"));
    this.fillCode(code, line, spans, marks, cssLine);
    this.placeLineCarets(code, line);
    if (this.options.blame && row.classList.contains("qe-active") && line.text.trim()) {
      const blame = element("span", "qe-blame");
      blame.textContent = this.options.blame;
      code.append(blame);
    }
    row.append(gutter, code);
    return row;
  }

  private fillCode(code: HTMLElement, line: { from: number; to: number; text: string }, spans: TokenSpan[], marks: Diagnostic[], cssLine = false) {
    const heads = this.selection.ranges.map((range) => range.head).filter((head) => head >= line.from && head <= line.to);
    const inlays = this.inlays.filter((hint) => hint.offset >= line.from && hint.offset <= line.to);
    const cuts = new Set<number>([0, line.text.length]);
    for (const span of spans) {
      cuts.add(clampLine(span.from, line.text.length));
      cuts.add(clampLine(span.to, line.text.length));
    }
    for (const range of this.selection.ranges) {
      cuts.add(clampLine(rangeEdges(range).from - line.from, line.text.length));
      cuts.add(clampLine(rangeEdges(range).to - line.from, line.text.length));
    }
    for (const mark of marks) {
      cuts.add(clampLine(mark.from - line.from, line.text.length));
      cuts.add(clampLine(mark.to - line.from, line.text.length));
    }
    for (const head of heads) cuts.add(head - line.from);
    for (const hint of inlays) cuts.add(hint.offset - line.from);
    for (const span of this.semantic) {
      cuts.add(clampLine(span.from - line.from, line.text.length));
      cuts.add(clampLine(span.to - line.from, line.text.length));
    }
    const colors = colorMarks(line.text, spans, cssLine);
    for (const color of colors) cuts.add(clampLine(color.from, line.text.length));
    const points = [...cuts].filter((point) => point >= 0 && point <= line.text.length).sort((left, right) => left - right);
    for (let index = 0; index < points.length; index += 1) {
      const at = points[index] ?? 0;
      for (const hint of inlays.filter((item) => item.offset - line.from === at)) {
        const node = element("span", "qe-inlay");
        node.textContent = hint.text;
        code.append(node);
      }
      const next = points[index + 1];
      if (next === undefined || next <= at) continue;
      const absoluteFrom = line.from + at;
      const absoluteTo = line.from + next;
      const classes = ["qe-token"];
      const semantic = this.semantic.find((span) => span.from <= absoluteFrom && span.to >= absoluteTo);
      const type = semantic?.type ?? spans.find((span) => span.from <= at && span.to > at)?.type;
      if (type) classes.push(`qe-${type}`);
      if (this.selection.ranges.some((range) => overlap(rangeEdges(range).from, rangeEdges(range).to, absoluteFrom, absoluteTo))) {
        classes.push("qe-selected");
      }
      const diagnostic = marks.find((mark) => mark.message && overlap(mark.from, mark.to, absoluteFrom, absoluteTo));
      if (diagnostic) classes.push(diagnostic.severity === "warning" ? "qe-warning" : "qe-error");
      const current = this.currentMatch && overlap(this.currentMatch.from, this.currentMatch.to, absoluteFrom, absoluteTo);
      if (current) classes.push("qe-search-current");
      else if (marks.some((mark) => !mark.message && mark.severity === "info" && overlap(mark.from, mark.to, absoluteFrom, absoluteTo))) {
        classes.push("qe-search");
      }
      const paired = marks.some((mark) => mark.severity === "hint" && overlap(mark.from, mark.to, absoluteFrom, absoluteTo));
      if (paired) classes.push("qe-bracket");
      else if (next === at + 1 && this.bracketDepth.has(absoluteFrom)) classes.push(`qe-depth-${this.bracketDepth.get(absoluteFrom)}`);
      const node = element("span", classes.join(" "));
      const color = colors.find((item) => item.from === at);
      if (color) node.append(this.colorSwatch(line.from, color));
      node.append(document.createTextNode(displayText(line.text.slice(at, next), this.options.showWhitespace)));
      if (diagnostic?.message) node.title = diagnosticTitle(diagnostic);
      code.append(node);
    }
  }

  private placeLineCarets(code: HTMLElement, line: { from: number; to: number; text: string }) {
    const primary = primaryRange(this.selection).head;
    for (const range of this.selection.ranges) {
      const head = range.head;
      if (head < line.from || head > line.to) continue;
      const caret = element("span", head === primary ? "qe-caret is-primary" : "qe-caret");
      const raw = line.text.slice(0, head - line.from);
      const visual = this.options.showWhitespace ? displayText(raw, true) : expandTabs(raw, this.options.tabSize);
      caret.style.left = `${measureWidth(visual, this.font())}px`;
      code.append(caret);
    }
  }

  private onFindKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      this.closeFind();
      return;
    }
    if (event.key === "Enter" && event.target === this.findInput) {
      event.preventDefault();
      this.find(event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === "Enter" && event.target === this.replaceInput) {
      event.preventDefault();
      this.replace(false);
      return;
    }
    if (event.key === "F3") {
      event.preventDefault();
      this.find(event.shiftKey ? -1 : 1);
    }
  }

  private placeCaret() {
    const caret = this.root.querySelector(".qe-caret.is-primary");
    const head = primaryRange(this.selection).head;
    const edges = rangeEdges(primaryRange(this.selection));
    const line = this.doc.lineAt(head);
    const single = edges.from >= line.from && edges.to <= line.to;
    if (!this.composing) {
      this.syncingInput = true;
      if (single) {
        this.input.value = line.text;
        this.input.selectionStart = edges.from - line.from;
        this.input.selectionEnd = edges.to - line.from;
        this.inputLine = { from: line.from, text: line.text };
      } else {
        this.input.value = "";
        this.inputLine = null;
      }
      queueMicrotask(() => {
        this.syncingInput = false;
      });
    }
    if (!(caret instanceof HTMLElement)) return;
    const caretRect = caret.getBoundingClientRect();
    const host = this.scroller.getBoundingClientRect();
    this.input.style.left = `${caretRect.left - host.left + this.scroller.scrollLeft}px`;
    this.input.style.top = `${caretRect.top - host.top + this.scroller.scrollTop}px`;
  }

  private placeRuler() {
    let ruler = this.scroller.querySelector(".qe-ruler");
    if (!this.options.showRuler) {
      ruler?.remove();
      return;
    }
    const node = ruler instanceof HTMLElement ? ruler : element("div", "qe-ruler");
    if (!node.isConnected) this.scroller.append(node);
    node.style.left = `${gutterWidth() + this.charWidth() * this.options.rulerColumn}px`;
  }

  private measure() {
    if (this.measuring) return;
    let changed = false;
    for (const row of this.windowPane.querySelectorAll<HTMLElement>(".qe-row")) {
      const number = Number(row.dataset.line);
      const measured = Math.max(this.lineHeight(), row.offsetHeight);
      if (Math.abs((this.heights[number - 1] ?? 0) - measured) > 1) {
        this.heights[number - 1] = measured;
        changed = true;
      }
    }
    if (!changed) return;
    this.measuring = true;
    this.space.style.height = `${this.totalHeight()}px`;
    this.measuring = false;
  }

  private paintMinimap() {
    if (!this.options.minimap) return;
    const width = 64;
    const height = Math.max(this.root.clientHeight, 1);
    const ratio = window.devicePixelRatio || 1;
    this.minimap.width = width * ratio;
    this.minimap.height = height * ratio;
    this.minimap.style.width = `${width}px`;
    this.minimap.style.height = `${height}px`;
    const context = this.minimap.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const lines = Math.max(this.doc.lineCount, 1);
    const row = height / lines;
    context.fillStyle = this.options.theme.editorForeground;
    const step = Math.max(1, Math.floor(lines / height));
    for (let number = 1; number <= lines; number += step) {
      const length = Math.min(this.doc.line(number).text.length, 120);
      context.globalAlpha = 0.45;
      context.fillRect(2, (number - 1) * row, Math.max(2, (length / 120) * (width - 4)), Math.max(row * step - 0.5, 1));
    }
  }

  private totalHeight(): number {
    return this.heights.reduce((sum, value) => sum + value, 0);
  }

  private offsetOf(line: number): number {
    let offset = 0;
    for (let index = 0; index < line - 1 && index < this.heights.length; index += 1) offset += this.heights[index] ?? 0;
    return offset;
  }

  private onKey(event: KeyboardEvent) {
    const target = event.target;
    if (!this.colorPicker.hidden && event.key === "Escape") {
      event.preventDefault();
      this.closeColor();
      return;
    }
    if (target instanceof Node && this.colorPicker.contains(target)) {
      if (event.key === "Escape" || event.key === "Enter") {
        event.preventDefault();
        if (event.key === "Enter") this.applyColorText();
        this.closeColor();
      }
      return;
    }
    const inField = target instanceof HTMLInputElement;
    if (inField && event.key === "Escape") {
      event.preventDefault();
      this.closeFind();
      return;
    }
    if (inField && event.key !== "F3") return;
    if (this.composing || event.isComposing) return;
    if (this.completions.length > 0 && (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Escape" || event.key === "Enter" || event.key === "Tab")) {
      event.preventDefault();
      if (event.key === "Escape") this.closeCompletions();
      else if (event.key === "ArrowDown" || event.key === "ArrowUp") this.moveCompletion(event.key === "ArrowDown" ? 1 : -1);
      else this.accept(this.completions[this.completionIndex]);
      return;
    }
    const chord = eventChord(event);
    if (chord) {
      const command = commandForChord(this.options.bindings, chord);
      const action = command ? COMMANDS[command] : undefined;
      if (command && action && editorCommands.has(command)) {
        event.preventDefault();
        void this.perform(action);
        return;
      }
    }
    const key = event.key;
    const commandKey = event.ctrlKey || event.metaKey;
    if (commandKey && key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) this.redo();
      else this.undo(false);
      return;
    }
    if (commandKey && key.toLowerCase() === "y") {
      event.preventDefault();
      this.redo();
      return;
    }
    if (commandKey && key.toLowerCase() === "a") {
      event.preventDefault();
      this.setSelection(selectAll(this.doc));
      return;
    }
    if (commandKey && key.toLowerCase() === "d") {
      event.preventDefault();
      this.selectNext();
      return;
    }
    if (key === "ArrowLeft" || key === "ArrowRight") {
      event.preventDefault();
      this.goal = null;
      const direction = key === "ArrowLeft" ? -1 : 1;
      const next = commandKey ? moveByWord(this.doc, this.selection, direction, event.shiftKey) : moveByCharacter(this.doc, this.selection, direction, event.shiftKey);
      this.setSelection(next);
      return;
    }
    if (key === "ArrowUp" || key === "ArrowDown") {
      event.preventDefault();
      const moved = moveVertical(this.doc, this.selection, key === "ArrowUp" ? -1 : 1, event.shiftKey, this.goal, this.options.tabSize);
      this.goal = moved.goal;
      this.setSelection(moved.selection);
      return;
    }
    if (key === "Home" || key === "End") {
      event.preventDefault();
      this.goal = null;
      const next = commandKey
        ? moveToDocumentEdge(this.doc, this.selection, key === "Home" ? "start" : "end", event.shiftKey)
        : moveToLineEdge(this.doc, this.selection, key === "Home" ? "start" : "end", event.shiftKey);
      this.setSelection(next);
      return;
    }
    if (key === "PageUp" || key === "PageDown") {
      event.preventDefault();
      const amount = Math.max(1, Math.floor((this.scroller.clientHeight || this.lineHeight()) / this.lineHeight()) - 1);
      let selection = this.selection;
      let goal = this.goal;
      for (let step = 0; step < amount; step += 1) {
        const moved = moveVertical(this.doc, selection, key === "PageUp" ? -1 : 1, event.shiftKey, goal, this.options.tabSize);
        selection = moved.selection;
        goal = moved.goal;
      }
      this.goal = goal;
      this.setSelection(selection);
      return;
    }
    if (key === "Backspace" || key === "Delete") {
      event.preventDefault();
      this.deleteText(key === "Backspace" ? -1 : 1, commandKey || event.altKey);
      return;
    }
    if (key === "Enter") {
      event.preventDefault();
      this.insertEnter();
      return;
    }
    if (key === "Tab") {
      event.preventDefault();
      if (this.snippet) {
        this.moveSnippet(event.shiftKey ? -1 : 1);
        return;
      }
      if (!event.shiftKey && this.tryEmmet()) return;
      this.shiftIndent(event.shiftKey ? -1 : 1);
      return;
    }
    if (key === "Escape") {
      this.snippet = null;
      this.closeCompletions();
      this.signature.hidden = true;
    }
  }

  private onInput() {
    if (this.composing || this.syncingInput || !this.inputLine) return;
    const next = this.input.value;
    if (next === this.inputLine.text) return;
    const edit = commonEdit(this.inputLine.text, next);
    const from = this.inputLine.from + edit.from;
    const to = this.inputLine.from + edit.to;
    if (edit.insert.length === 1 && from === to) {
      this.insertText(edit.insert);
      return;
    }
    this.replaceRange(from, to, edit.insert);
  }

  private onComposition(_event: CompositionEvent) {
    this.composing = false;
    this.onInput();
  }

  private onPaste(event: ClipboardEvent) {
    event.preventDefault();
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (text) this.pasteText(text);
  }

  private onCopy(event: ClipboardEvent, cut: boolean) {
    event.preventDefault();
    const text = selectionText(this.doc, this.selection);
    event.clipboardData?.setData("text/plain", text);
    if (cut && text) this.insertText("");
  }

  private async copy(cut: boolean) {
    const text = selectionText(this.doc, this.selection);
    if (navigator.clipboard) await navigator.clipboard.writeText(text);
    if (cut && text) this.insertText("");
  }

  private async paste() {
    const text = navigator.clipboard ? await navigator.clipboard.readText() : "";
    if (text) this.pasteText(text);
  }

  private pasteText(text: string) {
    const normalized = text.replace(/\r\n/g, "\n");
    const rows = normalized.split("\n");
    const count = this.selection.ranges.length;
    if (count > 1 && rows.length === count) {
      this.insertPieces(rows);
      return;
    }
    if (rows.length > 1 && count === 1) {
      const line = this.doc.lineAt(primaryRange(this.selection).head);
      const indent = /^[ \t]*/.exec(line.text)?.[0] ?? "";
      this.insertText(reindentPaste(normalized, indent));
      return;
    }
    this.insertText(normalized);
  }

  private insertPieces(pieces: string[]) {
    if (this.options.readOnly) return;
    const ordered = this.selection.ranges.map((range, index) => ({ range, index })).sort((left, right) => rangeEdges(right.range).from - rangeEdges(left.range).from);
    this.history.end();
    this.typedAt = 0;
    this.snippet = null;
    const next: { anchor: number; head: number }[] = [];
    this.history.begin();
    let touch = this.doc.length;
    for (const item of ordered) {
      const edges = rangeEdges(item.range);
      const insert = pieces[item.index] ?? "";
      touch = Math.min(touch, edges.from);
      this.adjustFolds(edges.from, edges.to, insert);
      this.history.apply(this.doc, edges.from, edges.to, insert);
      next.push({ anchor: edges.from + insert.length, head: edges.from + insert.length });
    }
    this.history.end();
    this.selection = { ranges: next, primary: 0 };
    this.afterEdit(touch, pieces.join("\n"));
  }

  private replaceRange(from: number, to: number, insert: string) {
    if (this.options.readOnly) return;
    this.history.end();
    this.typedAt = 0;
    this.history.begin();
    this.adjustFolds(from, to, insert);
    this.history.apply(this.doc, from, to, insert);
    this.history.end();
    this.selection = selectionOf(from + insert.length);
    this.afterEdit(from, insert);
  }

  private insertEnter() {
    if (this.options.readOnly) return;
    const ranges = [...this.selection.ranges].sort((left, right) => rangeEdges(right).from - rangeEdges(left).from);
    this.history.end();
    this.typedAt = 0;
    this.snippet = null;
    const next: { anchor: number; head: number }[] = [];
    this.history.begin();
    let touch = this.doc.length;
    for (const range of ranges) {
      const edges = rangeEdges(range);
      touch = Math.min(touch, edges.from);
      const line = this.doc.lineAt(edges.from);
      const spansLines = edges.to > line.to;
      let insert = "\n";
      let cursor = 1;
      if (!spansLines) {
        const start = edges.from - line.from;
        const end = Math.min(line.text.length, edges.to - line.from);
        const logical = line.text.slice(0, start) + line.text.slice(end);
        const edit = enterEdit(logical, start, this.options.tabSize, this.options.useTabs, this.behavior());
        insert = edit.insert;
        cursor = edit.cursor;
      }
      this.adjustFolds(edges.from, edges.to, insert);
      this.history.apply(this.doc, edges.from, edges.to, insert);
      const head = edges.from + cursor;
      next.push({ anchor: head, head });
    }
    this.history.end();
    this.selection = { ranges: next, primary: 0 };
    this.afterEdit(touch, "\n");
  }

  private insertText(text: string) {
    if (this.options.readOnly) return;
    const lengthBefore = this.doc.length;
    const ranges = [...this.selection.ranges].sort((left, right) => rangeEdges(right).from - rangeEdges(left).from);
    const only = ranges.length === 1 ? rangeEdges(ranges[0]!) : null;
    const preview = only && text.length === 1 ? this.typedExpansion(only.from, only.to, text) : null;
    const burstInsert = preview?.insert ?? text;
    const burst = !this.rectangular && Boolean(only && only.from === only.to && burstInsert.length === 1 && burstInsert !== "\n");
    const now = Date.now();
    if (burst && only && now - this.typedAt < 800 && this.history.extend(this.doc, only.from, only.to, burstInsert)) {
      this.shiftStops(only.from, only.to - only.from, burstInsert.length);
      const head = this.reindentAt(preview?.head ?? only.from + burstInsert.length);
      this.selection = { ranges: [{ anchor: head, head }], primary: 0 };
      this.typedAt = now;
      this.afterEdit(only.from, text, this.plainInsert(text, lengthBefore, ranges.length));
      return;
    }
    this.history.end();
    const next: { anchor: number; head: number }[] = [];
    this.history.begin();
    let touch = this.doc.length;
    for (const range of ranges) {
      const edges = rangeEdges(range);
      touch = Math.min(touch, edges.from);
      const pad = this.rectPad(edges, text);
      const closed = text.length === 1 ? this.typedExpansion(edges.from, edges.to, text) : null;
      const typed = closed?.insert ?? text;
      const insert = pad + typed;
      const head = (closed?.head ?? edges.from + text.length) + pad.length;
      this.adjustFolds(edges.from, edges.to, insert);
      this.history.apply(this.doc, edges.from, edges.to, insert);
      const placed = this.reindentAt(head);
      next.push({ anchor: placed, head: placed });
    }
    if (!burst) this.history.end();
    this.typedAt = burst ? now : 0;
    this.selection = { ranges: next, primary: 0 };
    this.afterEdit(touch, text, this.plainInsert(text, lengthBefore, ranges.length));
  }

  private plainInsert(text: string, lengthBefore: number, carets: number): boolean {
    return carets === 1 && text.length === 1 && this.doc.length === lengthBefore + 1 && !/[\n()[\]{}'"<>`]/.test(text);
  }

  private typedExpansion(from: number, to: number, typed: string): { insert: string; head: number } | null {
    if (typed === ">" && from === to && this.behavior().htmlTags) {
      const closing = htmlClosingTag(this.doc.slice(this.doc.lineAt(from).from, from));
      if (closing) return { insert: `>${closing}`, head: from + 1 };
    }
    return autoClose(this.doc.toString(), from, to, typed, this.behavior().brackets);
  }

  private reindentAt(head: number): number {
    const behavior = this.behavior();
    if (!behavior.indent?.decrease && !behavior.htmlTags) return head;
    const line = this.doc.lineAt(Math.min(head, this.doc.length));
    const updated = reindentLine(this.doc.toString(), line.from, line.text, head - line.from, this.options.tabSize, this.options.useTabs, behavior);
    if (!updated) return head;
    this.shiftStops(line.from, line.text.length - updated.text.length, 0);
    this.history.apply(this.doc, line.from, line.to, updated.text);
    return line.from + updated.column;
  }

  private deleteText(direction: -1 | 1, byWord: boolean) {
    if (this.options.readOnly) return;
    this.history.end();
    this.typedAt = 0;
    const ranges = [...this.selection.ranges].sort((left, right) => rangeEdges(right).from - rangeEdges(left).from);
    const next: { anchor: number; head: number }[] = [];
    this.history.begin();
    let touch = this.doc.length;
    for (const range of ranges) {
      const edges = rangeEdges(range);
      let from = edges.from;
      let to = edges.to;
      if (from === to) {
        const text = this.doc.toString();
        if (direction < 0 && byWord) from = moveByWord(this.doc, selectionOf(from), -1, false).ranges[0]?.head ?? from;
        else if (direction > 0 && byWord) to = moveByWord(this.doc, selectionOf(to), 1, false).ranges[0]?.head ?? to;
        else if (direction < 0) {
          const pair = `${text[from - 1] ?? ""}${text[from] ?? ""}`;
          const pairs = new Set((this.behavior().brackets ?? [["(", ")"], ["[", "]"], ["{", "}"], ['"', '"'], ["'", "'"]]).map((item) => item.join("")));
          if (pairs.has(pair)) {
            from -= 1;
            to += 1;
          } else from = stepBackward(text, from);
        } else to = Math.min(this.doc.length, to + 1);
      }
      touch = Math.min(touch, from);
      this.adjustFolds(from, to, "");
      this.history.apply(this.doc, from, to, "");
      next.push({ anchor: from, head: from });
    }
    this.history.end();
    this.selection = { ranges: next, primary: 0 };
    this.afterEdit(touch, "");
  }

  private afterEdit(offset: number, inserted: string, patch = false) {
    const line = this.doc.lineAt(Math.min(offset, this.doc.length)).number;
    this.dirty = line;
    this.folds = this.folds.filter((fold) => fold.end <= this.doc.lineCount && fold.start >= 1);
    this.providedFolds = this.providedFolds.filter((fold) => fold.end <= this.doc.lineCount && fold.start >= 1);
    this.goal = null;
    this.closeCompletions();
    if (!this.colorApplying && !this.colorPicker.hidden) this.closeColor();
    const sameLines = this.heights.length === this.doc.lineCount;
    const patched = patch && sameLines && !inserted.includes("\n") && this.shiftStructure(offset) && this.paintTouched(line, offset);
    if (!patched) {
      this.states.splice(line);
      if (!sameLines) this.resetHeights();
      this.paint();
    }
    this.revealHead();
    this.handlers.onChange(this.doc.toString());
    this.report();
    this.scheduleLanguage();
    if (inserted.endsWith("(") || inserted.endsWith(",")) void this.loadSignature();
    else this.signature.hidden = true;
    if (!this.formatting && !this.snippet && (inserted.endsWith("}") || inserted.includes("\n"))) void this.formatTyped(offset);
  }

  private undo(redo: boolean) {
    const group = redo ? this.history.redo(this.doc) : this.history.undo(this.doc);
    if (!group?.[0]) return;
    const edit = redo ? group[group.length - 1] : group[0];
    const head = redo && edit ? edit.from + edit.inserted.length : edit?.from ?? 0;
    this.selection = selectionOf(head);
    this.states = [];
    this.dirty = 1;
    this.resetHeights();
    this.paint();
    this.revealHead();
    this.handlers.onChange(this.doc.toString());
    this.report();
  }

  private redo() {
    this.undo(true);
  }

  private setSelection(selection: Selection) {
    this.selection = selection;
    if (!this.rectHold) this.rectangular = false;
    if (!this.snippetNav) this.snippet = null;
    this.closeCompletions();
    this.paint();
    this.revealHead();
    this.report();
  }

  private revealHead() {
    const line = this.doc.lineAt(primaryRange(this.selection).head).number;
    const top = this.offsetOf(line);
    const bottom = top + (this.heights[line - 1] ?? this.lineHeight());
    if (top < this.scroller.scrollTop) this.scroller.scrollTop = top;
    else if (bottom > this.scroller.scrollTop + this.scroller.clientHeight) {
      this.scroller.scrollTop = bottom - this.scroller.clientHeight;
    }
  }

  private scrollTo(line: number) {
    this.scroller.scrollTop = this.offsetOf(line);
  }

  private report() {
    const head = primaryRange(this.selection).head;
    const line = this.doc.lineAt(head);
    const range = viewportFromHeights(this.scroller.scrollTop, this.scroller.clientHeight || this.lineHeight(), this.heights, 0);
    this.handlers.onCursor(head, this.scroller.scrollTop, line.number, head - line.from + 1, range.from);
  }

  private onMouseDown(event: MouseEvent) {
    if (event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const swatch = target.closest(".qe-swatch");
    if (swatch instanceof HTMLElement) {
      event.preventDefault();
      event.stopPropagation();
      this.openColor(swatch);
      return;
    }
    const breakpoint = target.closest("[data-breakpoint]");
    if (breakpoint instanceof HTMLElement) {
      event.preventDefault();
      this.handlers.onToggleBreakpoint(Number(breakpoint.dataset.breakpoint));
      return;
    }
    const fold = target.closest("[data-fold]");
    if (fold instanceof HTMLElement) {
      event.preventDefault();
      this.toggleFold(Number(fold.dataset.fold));
      return;
    }
    const point = this.pointAt(event);
    if (!point) return;
    event.preventDefault();
    this.focus();
    if (event.detail === 2) {
      this.setSelection(selectWord(this.doc, point.offset));
      return;
    }
    if (event.detail === 3) {
      this.setSelection(selectLine(this.doc, point.offset));
      return;
    }
    if (event.altKey && event.shiftKey) {
      this.rectangular = true;
      this.rectHold = true;
      this.rectAnchorColumn = point.column;
      this.rectHeadColumn = point.column;
      this.drag = { mode: "rect", ...point };
      this.setSelection(rectangularSelection(this.doc, point.line, point.column, point.line, point.column, this.options.tabSize));
      return;
    }
    if (event.altKey) {
      this.drag = { mode: "caret", ...point };
      this.setSelection(addRange(this.selection, { anchor: point.offset, head: point.offset }));
      return;
    }
    const anchor = event.shiftKey ? primaryRange(this.selection).anchor : point.offset;
    this.drag = { mode: "extend", ...point };
    this.goal = null;
    this.setSelection(selectionOf(anchor, point.offset));
  }

  private onMouseMove(event: MouseEvent) {
    if (!this.drag) {
      this.scheduleHover(event);
      return;
    }
    const point = this.pointAt(event);
    if (!point) return;
    if (this.drag.mode === "rect") {
      this.rectHeadColumn = point.column;
      this.setSelection(rectangularSelection(this.doc, this.drag.line, this.drag.column, point.line, point.column, this.options.tabSize));
      return;
    }
    const anchor = this.drag.mode === "extend" ? primaryRange(this.selection).anchor : this.drag.offset;
    this.setSelection(selectionOf(anchor, point.offset));
  }

  private pointAt(event: MouseEvent): { line: number; column: number; offset: number } | null {
    const row = event.target instanceof Element ? event.target.closest(".qe-row") : null;
    const chosen = row instanceof HTMLElement ? row : this.rowFromY(event.clientY);
    if (!chosen) return null;
    const number = Number(chosen.dataset.line);
    const line = this.doc.line(number);
    const code = chosen.querySelector(".qe-code");
    if (!(code instanceof HTMLElement)) return { line: number, column: 0, offset: line.from };
    const rect = code.getBoundingClientRect();
    const offset = line.from + offsetFromX(line.text, event.clientX - rect.left, this.font(), this.options.tabSize);
    return { line: number, column: columnOf(line.text, offset - line.from, this.options.tabSize), offset };
  }

  private rowFromY(clientY: number): HTMLElement | null {
    const rows = [...this.windowPane.querySelectorAll<HTMLElement>(".qe-row")];
    let found = rows[0] ?? null;
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (clientY >= rect.top) found = row;
    }
    return found;
  }

  private font(): string {
    return `${this.options.fontSize}px ${this.options.fontFamily}`;
  }

  private charWidth(): number {
    return measureWidth("0", this.font());
  }

  private onMinimap(event: MouseEvent) {
    event.preventDefault();
    const bounds = this.minimap.getBoundingClientRect();
    const ratio = (event.clientY - bounds.top) / Math.max(bounds.height, 1);
    const line = Math.min(this.doc.lineCount, Math.max(1, Math.ceil(ratio * this.doc.lineCount)));
    this.revealLine(line);
  }

  private openFind(replace: boolean) {
    this.findBar.hidden = false;
    this.replaceRow.hidden = this.options.readOnly || !replace;
    const selected = selectionText(this.doc, this.selection);
    if (selected && !selected.includes("\n")) this.findInput.value = selected;
    this.query = { ...this.query, search: this.findInput.value, replace: this.replaceInput.value };
    this.findInput.focus();
    this.findInput.select();
    this.paint();
  }

  private closeFind() {
    this.findBar.hidden = true;
    this.gotoRow.hidden = true;
    this.focus();
    this.paint();
  }

  private openGoto() {
    this.findBar.hidden = false;
    this.gotoRow.hidden = false;
    this.gotoInput.focus();
    this.gotoInput.select();
  }

  private goToInput() {
    const line = Number(this.gotoInput.value);
    if (Number.isFinite(line)) this.revealLine(line);
  }

  private find(direction: 1 | -1) {
    const text = this.doc.toString();
    const head = primaryRange(this.selection).head;
    const match = direction > 0 ? nextMatch(text, this.query, head, true) : previousMatch(text, this.query, head, true);
    if (!match) return;
    this.setSelection(selectionOf(match.from, match.to));
  }

  private replace(all: boolean) {
    if (this.options.readOnly) return;
    const text = this.doc.toString();
    if (all) {
      const result = replaceAll(text, this.query, this.query.replace ?? "");
      if (result.count === 0) return;
      this.folds = [];
      this.history.apply(this.doc, 0, this.doc.length, result.text);
      this.selection = selectionOf(0);
      this.afterEdit(0, result.text);
      return;
    }
    const result = replaceOne(text, this.query, this.query.replace ?? "", primaryRange(this.selection).head);
    if (!result) return;
    this.folds = [];
    this.history.apply(this.doc, 0, this.doc.length, result.text);
    this.selection = selectionOf(result.cursor);
    this.afterEdit(0, result.text);
  }

  private selectMatches() {
    const matches = searchMatches(this.doc.toString(), this.query);
    if (matches.length === 0) return;
    this.selection = {
      ranges: matches.map((match) => ({ anchor: match.from, head: match.to })),
      primary: 0,
    };
    this.paint();
    this.report();
  }

  private selectNext() {
    const current = primaryRange(this.selection);
    const edges = rangeEdges(current);
    const text = this.doc.toString();
    const needle = edges.from === edges.to ? wordAt(text, current.head, this.behavior().wordPattern).text : text.slice(edges.from, edges.to);
    if (!needle) return;
    const from = edges.to;
    const found = text.indexOf(needle, from);
    const at = found >= 0 ? found : text.indexOf(needle);
    if (at < 0) return;
    this.setSelection(addRange(this.selection, { anchor: at, head: at + needle.length }));
  }

  private applyLineEdits(edits: { from: number; to: number; insert: string }[]) {
    if (this.options.readOnly || edits.length === 0) return;
    const ordered = [...edits].sort((left, right) => right.from - left.from);
    this.history.begin();
    for (const edit of ordered) {
      this.adjustFolds(edit.from, edit.to, edit.insert);
      this.history.apply(this.doc, edit.from, edit.to, edit.insert);
    }
    this.history.end();
    this.selection = selectionOf(ordered[ordered.length - 1]?.from ?? 0);
    this.afterEdit(ordered[ordered.length - 1]?.from ?? 0, "");
  }

  private duplicate() {
    const blocks = selectedLines(this.doc, this.selection);
    this.applyLineEdits(blocks.map((block) => ({ from: this.doc.line(block.end).to, to: this.doc.line(block.end).to, insert: `\n${this.doc.slice(this.doc.line(block.start).from, this.doc.line(block.end).to)}` })));
  }

  private moveLines(direction: -1 | 1) {
    const blocks = selectedLines(this.doc, this.selection);
    if (direction < 0 && blocks.some((block) => block.start === 1)) return;
    if (direction > 0 && blocks.some((block) => block.end === this.doc.lineCount)) return;
    const edits = blocks.map((block) => {
      if (direction < 0) {
        const previous = this.doc.line(block.start - 1);
        const blockText = this.doc.slice(this.doc.line(block.start).from, this.doc.line(block.end).to);
        return { from: previous.from, to: this.doc.line(block.end).to, insert: `${blockText}\n${previous.text}` };
      }
      const next = this.doc.line(block.end + 1);
      const blockText = this.doc.slice(this.doc.line(block.start).from, this.doc.line(block.end).to);
      return { from: this.doc.line(block.start).from, to: next.to, insert: `${next.text}\n${blockText}` };
    });
    this.applyLineEdits(direction > 0 ? edits.reverse() : edits);
  }

  private shiftIndent(direction: 1 | -1) {
    const unit = indentUnit(this.options.tabSize, this.options.useTabs);
    const blocks = selectedLines(this.doc, this.selection);
    const empty = this.selection.ranges.every((range) => rangeEdges(range).from === rangeEdges(range).to);
    if (empty && direction > 0) {
      this.insertText(unit);
      return;
    }
    this.applyLineEdits(
      blocks.map((block) => {
        const lines = [];
        for (let number = block.start; number <= block.end; number += 1) {
          const text = this.doc.line(number).text;
          lines.push(direction > 0 ? `${unit}${text}` : outdent(text, unit, this.options.tabSize));
        }
        return { from: this.doc.line(block.start).from, to: this.doc.line(block.end).to, insert: lines.join("\n") };
      }),
    );
  }

  private tryEmmet(): boolean {
    const language = this.options.languageId;
    if (language !== "html" && language !== "css") return false;
    const head = primaryRange(this.selection).head;
    if (rangeEdges(primaryRange(this.selection)).from !== head) return false;
    const line = this.doc.lineAt(head);
    const before = this.doc.slice(line.from, head);
    const match = /[^\s]+$/.exec(before);
    if (!match) return false;
    const expanded = expandEmmet(match[0], language);
    if (!expanded) return false;
    const from = head - match[0].length;
    this.adjustFolds(from, head, expanded);
    this.history.apply(this.doc, from, head, expanded);
    this.selection = selectionOf(from + expanded.length);
    this.afterEdit(from, expanded);
    return true;
  }

  private toggleFold(line: number) {
    const existing = this.folds.findIndex((fold) => fold.start === line);
    if (existing >= 0) this.folds.splice(existing, 1);
    else {
      const range = this.foldRange(line, this.lineTexts());
      if (range) this.folds.push(range);
    }
    this.resetHeights();
    this.paint();
  }

  private foldAt(line: number) {
    if (!this.folds.some((fold) => fold.start === line)) this.toggleFold(line);
  }

  private unfoldAt(line: number) {
    const before = this.folds.length;
    this.folds = this.folds.filter((fold) => !(line >= fold.start && line <= fold.end));
    if (this.folds.length !== before) {
      this.resetHeights();
      this.paint();
    }
  }

  private foldAll() {
    const lines = this.lineTexts();
    const folds: Fold[] = [];
    for (let number = 1; number <= lines.length; number += 1) {
      const range = this.foldRange(number, lines);
      if (range) folds.push(range);
    }
    this.folds = folds;
    this.resetHeights();
    this.paint();
  }

  private scheduleLanguage() {
    window.clearTimeout(this.completionTimer);
    window.clearTimeout(this.hintTimer);
    const serial = ++this.languageSerial;
    this.completionTimer = window.setTimeout(() => void this.loadCompletions(false, serial), 120);
    this.hintTimer = window.setTimeout(() => {
      void this.loadHints(serial);
      void this.loadFolds(serial);
      void this.loadSemantic(serial);
    }, 300);
    void this.loadDiagnostics(serial);
  }

  private async loadCompletions(explicit: boolean, serial = this.languageSerial) {
    await this.syncLanguage();
    if (!explicit && serial !== this.languageSerial) return;
    const head = primaryRange(this.selection).head;
    const text = this.doc.toString();
    const word = wordAt(text, head, this.behavior().wordPattern);
    const triggers = this.behavior().triggerCharacters;
    const trigger = word.text.length === 0 ? completionTrigger(text, word.from, triggers) : null;
    if (!explicit && word.text.length === 0 && !trigger) {
      this.closeCompletions();
      return;
    }
    const items = await this.gatherCompletions(text, head, explicit, trigger);
    const ranked = rankCompletions(items, word.text);
    if (ranked.length === 0) {
      this.closeCompletions();
      return;
    }
    this.completions = ranked.slice(0, 40);
    this.completionIndex = 0;
    this.completionAt = word.from;
    this.renderCompletions();
  }

  private async syncLanguage() {
    try {
      await this.handlers.onSync?.();
    } catch {
      /* Completion still uses the text in the editor. */
    }
  }

  private async gatherCompletions(text: string, offset: number, explicit: boolean, trigger: string | null): Promise<CompletionItem[]> {
    const word = wordAt(text, offset, this.behavior().wordPattern);
    const items: CompletionItem[] = [];
    if (word.text.length > 0) {
      items.push(
        ...snippetsFor(this.options.languageId).map((snippet) => ({
          label: snippet.label,
          insertText: snippet.template,
          filterText: snippet.label,
          type: "snippet",
          detail: "snippet",
        })),
      );
    }
    for (const provider of completionProvidersFor(this.options.languageId)) {
      items.push(...(await provider.provide({ text, offset, explicit, languageId: this.options.languageId })));
    }
    if (this.options.serverLanguage) {
      const line = this.doc.lineAt(offset);
      const context = trigger ? { triggerKind: 2, triggerCharacter: trigger } : { triggerKind: 1 };
      try {
        const result = await lspRequest(this.options.serverLanguage, "textDocument/completion", {
          textDocument: { uri: pathToUri(this.options.path) },
          position: { line: line.number - 1, character: offset - line.from },
          context,
        });
        items.push(...completionItems(result).map((item) => completionFromLsp(item)));
      } catch {
        return items;
      }
    }
    return items;
  }

  private renderCompletions() {
    this.popup.hidden = false;
    this.popup.replaceChildren();
    this.completions.forEach((item, index) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = index === this.completionIndex ? "qe-completion is-active" : "qe-completion";
      const kind = element("span", "qe-kind");
      kind.textContent = item.type ?? "";
      const label = element("span", "qe-label");
      label.textContent = item.label;
      const detail = element("span", "qe-detail");
      detail.textContent = item.detail ?? "";
      row.append(kind, label, detail);
      row.addEventListener("mousedown", (event) => {
        event.preventDefault();
        this.accept(item);
      });
      this.popup.append(row);
    });
    const active = this.completions[this.completionIndex];
    if (active?.documentation) {
      const doc = element("div", "qe-doc");
      doc.textContent = active.documentation;
      this.popup.append(doc);
    }
    const caret = this.root.querySelector(".qe-caret.is-primary");
    if (caret instanceof HTMLElement) {
      const caretRect = caret.getBoundingClientRect();
      const host = this.root.getBoundingClientRect();
      this.popup.style.left = `${caretRect.left - host.left}px`;
      this.popup.style.top = `${caretRect.bottom - host.top + 4}px`;
    }
  }

  private moveCompletion(direction: number) {
    this.completionIndex = (this.completionIndex + direction + this.completions.length) % this.completions.length;
    this.renderCompletions();
  }

  private accept(item: CompletionItem | undefined) {
    if (!item || this.options.readOnly) return;
    const text = this.doc.toString();
    const head = primaryRange(this.selection).head;
    if (item.type === "snippet") {
      const expanded = expandTemplate(item.insertText || item.label);
      const word = wordAt(text, head, this.behavior().wordPattern);
      this.adjustFolds(word.from, head, expanded.text);
      this.history.apply(this.doc, word.from, head, expanded.text);
      this.snippet = expanded.stops.length > 1 ? { stops: expanded.stops.map((stop) => word.from + stop), index: 0 } : null;
      this.selection = selectionOf(word.from + expanded.cursor);
      this.closeCompletions();
      this.afterEdit(word.from, expanded.text);
      return;
    }
    const edit = acceptCompletion(text, head, item);
    this.adjustFolds(edit.from, edit.to, edit.insert);
    this.history.apply(this.doc, edit.from, edit.to, edit.insert);
    this.selection = selectionOf(edit.from + edit.insert.length);
    this.closeCompletions();
    this.afterEdit(edit.from, edit.insert);
  }

  private closeCompletions() {
    this.completions = [];
    this.popup.hidden = true;
    this.popup.replaceChildren();
  }

  private async loadDiagnostics(serial = this.languageSerial) {
    const text = this.doc.toString();
    const items: Diagnostic[] = [];
    for (const provider of diagnosticProvidersFor(this.options.languageId)) {
      items.push(...(await provider.provide(text)));
    }
    if (serial !== this.languageSerial || sameDiagnostics(this.localDiagnostics, items)) return;
    this.localDiagnostics = items;
    this.paint();
  }

  private async loadHints(serial = this.languageSerial) {
    const text = this.doc.toString();
    const visible = this.visibleOffsets();
    const provided: { offset: number; text: string }[] = [];
    for (const provider of inlayProvidersFor(this.options.languageId)) {
      provided.push(...(await provider.provide({ text, from: visible.from, to: visible.to, languageId: this.options.languageId })));
    }
    if (serial !== this.languageSerial) return;
    if (provided.length > 0) {
      if (sameInlays(this.inlays, provided)) return;
      this.inlays = provided;
      this.paint();
      return;
    }
    await this.syncLanguage();
    if (!this.options.serverLanguage) {
      this.inlays = [];
      return;
    }
    const end = this.doc.line(this.doc.lineCount);
    try {
      const result = await lspRequest(this.options.serverLanguage, "textDocument/inlayHint", {
        textDocument: { uri: pathToUri(this.options.path) },
        range: { start: { line: 0, character: 0 }, end: { line: end.number - 1, character: end.text.length } },
      });
      if (serial !== this.languageSerial) return;
      const hints = inlayItems(this.doc.toString(), result);
      if (sameInlays(this.inlays, hints)) return;
      this.inlays = hints;
      this.paint();
    } catch {
      this.inlays = [];
    }
  }

  private async loadSignature() {
    const head = primaryRange(this.selection).head;
    const text = this.doc.toString();
    for (const provider of signatureProvidersFor(this.options.languageId)) {
      const value = await provider.provide({ text, offset: head, languageId: this.options.languageId });
      if (value) {
        this.signatureText = value;
        this.signature.hidden = false;
        this.signature.textContent = value;
        return;
      }
    }
    await this.syncLanguage();
    if (!this.options.serverLanguage) return;
    const line = this.doc.lineAt(head);
    try {
      const result = await lspRequest(this.options.serverLanguage, "textDocument/signatureHelp", {
        textDocument: { uri: pathToUri(this.options.path) },
        position: { line: line.number - 1, character: head - line.from },
      });
      this.signatureText = signatureLabel(result);
      this.signature.hidden = !this.signatureText;
      this.signature.textContent = this.signatureText;
    } catch {
      this.signature.hidden = true;
    }
  }

  private scheduleHover(event: MouseEvent) {
    window.clearTimeout(this.hoverTimer);
    if (!this.options.serverLanguage && hoverProvidersFor(this.options.languageId).length === 0) return;
    this.hoverTimer = window.setTimeout(() => void this.loadHover(event), 200);
  }

  private async loadHover(event: MouseEvent) {
    const point = this.pointAt(event);
    if (!point) return;
    const text = this.doc.toString();
    for (const provider of hoverProvidersFor(this.options.languageId)) {
      const value = await provider.provide({ text, offset: point.offset, languageId: this.options.languageId });
      if (value) {
        this.showHover(value, event);
        return;
      }
    }
    await this.syncLanguage();
    if (!this.options.serverLanguage) {
      this.hover.hidden = true;
      return;
    }
    const line = this.doc.line(point.line);
    try {
      const result = await lspRequest(this.options.serverLanguage, "textDocument/hover", {
        textDocument: { uri: pathToUri(this.options.path) },
        position: { line: line.number - 1, character: point.offset - line.from },
      });
      const text = markup(result);
      if (text) this.showHover(text, event);
      else this.hover.hidden = true;
    } catch {
      this.hover.hidden = true;
    }
  }

  applyEdits(edits: { from: number; to: number; insert: string }[]) {
    if (this.options.readOnly || edits.length === 0) return;
    const ordered = [...edits].sort((left, right) => right.from - left.from);
    this.history.end();
    this.snippet = null;
    this.history.begin();
    for (const edit of ordered) {
      this.adjustFolds(edit.from, edit.to, edit.insert);
      this.history.apply(this.doc, edit.from, edit.to, edit.insert);
    }
    this.history.end();
    const first = ordered[ordered.length - 1];
    this.selection = selectionOf((first?.from ?? 0) + (first?.insert.length ?? 0));
    this.afterEdit(first?.from ?? 0, first?.insert ?? "");
  }

  private buildColorPicker(): { root: HTMLElement; sv: HTMLElement; knob: HTMLElement; hue: HTMLInputElement; alpha: HTMLInputElement; text: HTMLInputElement } {
    const root = element("div", "qe-color");
    root.hidden = true;
    const sv = element("div", "qe-color-sv");
    const knob = element("div", "qe-color-knob");
    sv.append(knob);
    const hue = document.createElement("input");
    hue.type = "range";
    hue.min = "0";
    hue.max = "360";
    hue.className = "qe-color-hue";
    hue.setAttribute("aria-label", "Hue");
    const alpha = document.createElement("input");
    alpha.type = "range";
    alpha.min = "0";
    alpha.max = "100";
    alpha.className = "qe-color-alpha";
    alpha.setAttribute("aria-label", "Opacity");
    const text = document.createElement("input");
    text.type = "text";
    text.className = "qe-color-text";
    text.spellcheck = false;
    text.setAttribute("aria-label", "Color value");
    root.append(sv, hue, alpha, text);
    this.listen(sv, "pointerdown", (event) => {
      const pointer = event as PointerEvent;
      sv.setPointerCapture(pointer.pointerId);
      this.dragColorSv(pointer, sv);
    });
    this.listen(sv, "pointermove", (event) => {
      const pointer = event as PointerEvent;
      if (!sv.hasPointerCapture(pointer.pointerId)) return;
      this.dragColorSv(pointer, sv);
    });
    this.listen(hue, "input", () => {
      this.colorHsv.h = Number(hue.value);
      this.commitColorSliders();
    });
    this.listen(alpha, "input", () => {
      this.colorAlphaValue = Number(alpha.value) / 100;
      this.commitColorSliders();
    });
    this.listen(text, "input", () => this.applyColorText());
    this.listen(window, "mousedown", (event) => {
      if (root.hidden) return;
      const target = event.target;
      if (target instanceof Node && (root.contains(target) || (target instanceof Element && target.closest(".qe-swatch")))) return;
      this.closeColor();
    });
    return { root, sv, knob, hue, alpha, text };
  }

  private colorSwatch(lineFrom: number, color: ParsedColor): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "qe-swatch";
    button.dataset.colorFrom = String(lineFrom + color.from);
    button.dataset.colorTo = String(lineFrom + color.to);
    button.style.setProperty("--swatch", rgbaCss(color.rgba));
    button.title = "Choose color";
    button.setAttribute("aria-label", "Choose color");
    return button;
  }

  private openColor(swatch: HTMLElement) {
    const from = Number(swatch.dataset.colorFrom);
    const to = Number(swatch.dataset.colorTo);
    const text = this.doc.slice(from, to);
    const parsed = parseColor(text);
    if (!parsed || parsed.end !== text.length || this.options.readOnly) return;
    if (this.colorSession) {
      this.history.end();
      this.colorSession = false;
    }
    this.colorFrom = from;
    this.colorTo = to;
    this.colorForm = parsed.form;
    this.colorAlphaValue = parsed.rgba.a;
    const hsv = rgbToHsv(parsed.rgba.r, parsed.rgba.g, parsed.rgba.b);
    if (hsv.s > 0.02) this.colorHsv.h = hsv.h;
    this.colorHsv.s = hsv.s;
    this.colorHsv.v = hsv.v;
    this.colorLabel = text;
    this.colorText.classList.remove("is-invalid");
    this.colorPicker.hidden = false;
    this.syncColorUi();
    this.placeColorPicker(swatch);
  }

  private closeColor() {
    if (this.colorPicker.hidden && !this.colorSession) return;
    this.colorPicker.hidden = true;
    if (this.colorSession) {
      this.history.end();
      this.colorSession = false;
    }
  }

  private dragColorSv(event: PointerEvent, pad: HTMLElement) {
    const rect = pad.getBoundingClientRect();
    this.colorHsv.s = clampUnit((event.clientX - rect.left) / rect.width);
    this.colorHsv.v = clampUnit(1 - (event.clientY - rect.top) / rect.height);
    this.commitColorSliders();
  }

  private commitColorSliders() {
    const rgb = hsvToRgb(this.colorHsv.h, this.colorHsv.s, this.colorHsv.v);
    const next = formatColor({ ...rgb, a: this.colorAlphaValue }, this.colorForm);
    const parsed = parseColor(next);
    if (parsed && parsed.end === next.length) this.colorForm = parsed.form;
    this.writeColor(next);
  }

  private applyColorText() {
    const text = this.colorText.value.trim();
    const parsed = parseColor(text);
    if (!parsed || parsed.end !== text.length) {
      this.colorText.classList.add("is-invalid");
      return;
    }
    this.colorText.classList.remove("is-invalid");
    this.colorForm = parsed.form;
    this.colorAlphaValue = parsed.rgba.a;
    const hsv = rgbToHsv(parsed.rgba.r, parsed.rgba.g, parsed.rgba.b);
    if (hsv.s > 0.02) this.colorHsv.h = hsv.h;
    this.colorHsv.s = hsv.s;
    this.colorHsv.v = hsv.v;
    this.writeColor(text);
  }

  private writeColor(text: string) {
    if (this.options.readOnly || text === this.doc.slice(this.colorFrom, this.colorTo)) {
      this.colorLabel = text;
      this.syncColorUi();
      return;
    }
    const from = this.colorFrom;
    const to = this.colorTo;
    this.colorLabel = text;
    this.colorTo = from + text.length;
    this.colorApplying = true;
    if (!this.colorSession) {
      this.history.end();
      this.typedAt = 0;
      this.history.begin();
      this.colorSession = true;
    }
    this.adjustFolds(from, to, text);
    this.history.apply(this.doc, from, to, text);
    this.selection = selectionOf(from + text.length);
    this.afterEdit(from, text);
    this.colorApplying = false;
    this.syncColorUi();
  }

  private syncColorUi() {
    const rgb = hsvToRgb(this.colorHsv.h, this.colorHsv.s, this.colorHsv.v);
    this.colorSv.style.backgroundColor = `hsl(${this.colorHsv.h}, 100%, 50%)`;
    this.colorKnob.style.left = `${this.colorHsv.s * 100}%`;
    this.colorKnob.style.top = `${(1 - this.colorHsv.v) * 100}%`;
    this.colorHue.value = String(Math.round(this.colorHsv.h));
    this.colorAlpha.value = String(Math.round(this.colorAlphaValue * 100));
    this.colorAlpha.style.setProperty("--alpha", `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`);
    if (document.activeElement !== this.colorText) this.colorText.value = this.colorLabel;
  }

  private placeColorPicker(anchor: HTMLElement) {
    const host = this.root.getBoundingClientRect();
    const rect = anchor.getBoundingClientRect();
    const width = 232;
    const height = 248;
    let left = rect.left - host.left;
    let top = rect.bottom - host.top + 6;
    if (left + width > host.width) left = Math.max(8, host.width - width - 8);
    if (top + height > host.height) top = Math.max(8, rect.top - host.top - height - 6);
    this.colorPicker.style.left = `${left}px`;
    this.colorPicker.style.top = `${top}px`;
  }

  private repositionColor() {
    if (this.colorPicker.hidden) return;
    const swatch = this.windowPane.querySelector(`[data-color-from="${this.colorFrom}"]`);
    if (swatch instanceof HTMLElement) this.placeColorPicker(swatch);
  }

  private behavior(): LanguageBehavior {
    return behaviorOf(this.tokenizer());
  }

  private lineTexts(): string[] {
    const lines: string[] = [];
    for (let number = 1; number <= this.doc.lineCount; number += 1) lines.push(this.doc.line(number).text);
    return lines;
  }

  private canFold(line: number, lines: string[]): boolean {
    if (this.providedFolds.some((fold) => fold.start === line)) return true;
    const markers = this.behavior().folding?.markers;
    if (markers) {
      markers.start.lastIndex = 0;
      if (markers.start.test(lines[line - 1] ?? "")) return true;
    }
    if (this.behavior().folding?.offSide === false) return false;
    return hasNestedLine(lines, line);
  }

  private foldRange(line: number, lines: string[]): FoldRange | null {
    const provided = this.providedFolds.find((fold) => fold.start === line);
    if (provided) return provided;
    const markers = this.behavior().folding?.markers;
    if (markers) {
      const marked = markerFold(lines, line, markers.start, markers.end);
      if (marked) return marked;
    }
    if (this.behavior().folding?.offSide === false) return null;
    return foldableLines(lines, line);
  }

  private visibleOffsets(): { from: number; to: number } {
    const range = viewportFromHeights(this.scroller.scrollTop, this.scroller.clientHeight || this.lineHeight(), this.heights, 0);
    const fromLine = Math.min(Math.max(range.from, 1), this.doc.lineCount);
    const toLine = Math.min(Math.max(range.to, 1), this.doc.lineCount);
    return { from: this.doc.line(fromLine).from, to: this.doc.line(toLine).to };
  }

  private showHover(text: string, event: MouseEvent) {
    this.hover.hidden = false;
    this.hover.textContent = text;
    const host = this.root.getBoundingClientRect();
    this.hover.style.left = `${event.clientX - host.left}px`;
    this.hover.style.top = `${event.clientY - host.top + 16}px`;
  }

  private showFindCount(matches: { from: number; to: number }[]) {
    if (this.findBar.hidden || !this.query.search) {
      this.findCount.textContent = "";
      return;
    }
    const head = primaryRange(this.selection).head;
    const index = matches.findIndex((match) => head >= match.from && head <= match.to);
    this.findCount.textContent = `${index >= 0 ? index + 1 : 0} of ${matches.length}`;
  }

  private prepareBrackets(): (index: number) => boolean {
    const tokenizer = this.tokenizer();
    this.bracketDepth = new Map();
    if (!tokenizer) return () => false;
    const skip = new Uint8Array(this.doc.length);
    const opens = new Map<string, string>();
    const closes = new Set<string>();
    for (const [open, close] of this.behavior().brackets ?? [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"],
    ]) {
      if ("([{".includes(open) && ")]}".includes(close)) {
        opens.set(open, close);
        closes.add(close);
      }
    }
    let state = startTokenState(tokenizer);
    const stack: number[] = [];
    for (let number = 1; number <= this.doc.lineCount; number += 1) {
      const line = this.doc.line(number);
      const colored = tokenizeLine(tokenizer, state, line.text);
      state = colored.state;
      this.states[number] = copyTokenState(tokenizer, colored.state);
      for (const span of colored.spans) {
        const ignored = span.type === "string" || span.type === "comment";
        for (let index = span.from; index < span.to; index += 1) {
          const absolute = line.from + index;
          if (ignored) {
            skip[absolute] = 1;
            continue;
          }
          const char = line.text[index] ?? "";
          if (opens.has(char)) {
            this.bracketDepth.set(absolute, stack.length % 4);
            stack.push(stack.length);
          } else if (closes.has(char) && stack.length > 0) {
            stack.pop();
            this.bracketDepth.set(absolute, stack.length % 4);
          }
        }
      }
    }
    this.skipBrackets = skip;
    return (index) => skip[index] === 1;
  }

  private shiftStructure(from: number): boolean {
    const skip = this.skipBrackets;
    if (!skip) return false;
    const delta = this.doc.length - skip.length;
    if (delta === 0) return true;
    if (delta > 64 || delta < -64) return false;
    const next = new Uint8Array(this.doc.length);
    const head = Math.max(0, Math.min(from, skip.length));
    next.set(skip.subarray(0, head));
    if (delta > 0) {
      const tail = skip.subarray(Math.min(from, skip.length));
      if (from + delta + tail.length > next.length) return false;
      next.set(tail, from + delta);
    } else {
      const tail = skip.subarray(Math.min(skip.length, from - delta));
      if (from + tail.length > next.length) return false;
      next.set(tail, from);
    }
    this.skipBrackets = next;
    const depths = new Map<number, number>();
    for (const [offset, depth] of this.bracketDepth) depths.set(offset >= from ? offset + delta : offset, depth);
    this.bracketDepth = depths;
    return true;
  }

  private paintTouched(lineNumber: number, offset: number): boolean {
    if (!this.findBar.hidden && this.query.search) return false;
    const tokenizer = this.tokenizer();
    const line = this.doc.line(lineNumber);
    if (tokenizer) {
      const colored = tokenizeLine(tokenizer, this.stateBefore(lineNumber, tokenizer), line.text);
      const previous = this.states[lineNumber];
      if (previous && !sameTokenState(previous, colored.state)) return false;
      const column = offset - line.from;
      if (colored.spans.some((span) => (span.type === "string" || span.type === "comment") && column >= span.from && column < span.to)) return false;
    }
    const text = this.doc.toString();
    const head = primaryRange(this.selection).head;
    const bracket = this.skipBrackets && this.skipBrackets.length === text.length ? matchBracket(text, head, (index) => this.skipBrackets?.[index] === 1) : null;
    const lines = new Set<number>([lineNumber, ...this.markedLines]);
    if (bracket) {
      lines.add(this.doc.lineAt(bracket.from).number);
      lines.add(this.doc.lineAt(bracket.to).number);
    }
    const reported = diagnosticsFromReport(this.doc, this.options.diagnostics);
    const syntax = this.options.languageId === "json" ? jsonDiagnostics(text) : [];
    const marks = mergeDiagnostics(reported, [...syntax, ...this.localDiagnostics]);
    if (bracket) {
      marks.push({ from: bracket.from, to: bracket.from + 1, message: "", severity: "hint" });
      marks.push({ from: bracket.to, to: bracket.to + 1, message: "", severity: "hint" });
    }
    const source = this.lineCache();
    for (const number of lines) {
      const present = this.windowPane.querySelector(`[data-line="${number}"]`);
      if (!present) {
        if (number === lineNumber) return false;
        continue;
      }
      this.patchRow(number, marks, source);
    }
    this.markedLines = bracket ? [this.doc.lineAt(bracket.from).number, this.doc.lineAt(bracket.to).number] : [];
    this.placeCaret();
    this.measure();
    return true;
  }

  private patchRow(number: number, marks: Diagnostic[], lines: string[]): boolean {
    const current = this.windowPane.querySelector(`[data-line="${number}"]`);
    if (!(current instanceof HTMLElement)) return false;
    const tokenizer = this.tokenizer();
    const line = this.doc.line(number);
    const before = tokenizer ? this.stateBefore(number, tokenizer) : {};
    const cssLine = cssLanguage(this.options.languageId) || before.mode === "style" || before.mode === "styleAttr";
    let spans: TokenSpan[] = [];
    if (tokenizer) {
      const colored = tokenizeLine(tokenizer, before, line.text);
      spans = colored.spans;
      this.states[number] = copyTokenState(tokenizer, colored.state);
    }
    current.replaceWith(this.renderRow(line, spans, marks, this.canFold(number, lines), cssLine));
    return true;
  }

  private lineCache(): string[] {
    const lines: string[] = [];
    for (let number = 1; number <= this.doc.lineCount; number += 1) lines.push(this.doc.line(number).text);
    return lines;
  }

  private rectPad(edges: { from: number; to: number }, text: string): string {
    if (!this.rectangular || edges.from !== edges.to || text.includes("\n")) return "";
    const line = this.doc.lineAt(edges.from);
    const column = columnOf(line.text, edges.from - line.from, this.options.tabSize);
    const target = Math.max(this.rectAnchorColumn, this.rectHeadColumn);
    if (column >= target) return "";
    return " ".repeat(target - column);
  }

  private adjustFolds(from: number, to: number, insert: string) {
    const line = this.doc.lineAt(from).number;
    const removed = newlineCount(this.doc.slice(from, to));
    const inserted = newlineCount(insert);
    this.folds = shiftFolds(this.folds, line, removed, inserted);
    this.providedFolds = shiftFolds(this.providedFolds, line, removed, inserted);
    this.shiftStops(from, to - from, insert.length);
  }

  private shiftStops(from: number, removed: number, inserted: number) {
    if (!this.snippet) return;
    const delta = inserted - removed;
    this.snippet.stops = this.snippet.stops.map((stop) => (stop >= from ? stop + delta : stop));
  }

  private moveSnippet(direction: number) {
    if (!this.snippet) return;
    const next = this.snippet.index + direction;
    if (next < 0 || next >= this.snippet.stops.length) {
      this.snippet = null;
      return;
    }
    this.snippet.index = next;
    this.snippetNav = true;
    const at = this.snippet.stops[next] ?? 0;
    this.setSelection(selectionOf(at));
    this.snippetNav = false;
  }

  private async formatTyped(offset: number) {
    if (!this.handlers.formatLine || this.formatting) return;
    const target = this.doc.lineAt(Math.min(offset, this.doc.length));
    const previous = target.number > 1 ? this.doc.line(target.number - 1).text : "";
    const before = target.text;
    this.formatting = true;
    try {
      const formatted = await this.handlers.formatLine(before, previous);
      const current = this.doc.line(target.number);
      if (formatted == null || formatted === current.text || current.text !== before) return;
      this.history.end();
      this.typedAt = 0;
      this.history.begin();
      this.history.apply(this.doc, current.from, current.to, formatted);
      this.history.end();
      this.states.splice(current.number);
      this.paint();
      this.handlers.onChange(this.doc.toString());
    } finally {
      this.formatting = false;
    }
  }

  private async loadFolds(serial = this.languageSerial) {
    const providers = foldProvidersFor(this.options.languageId);
    if (providers.length === 0) return;
    const text = this.doc.toString();
    const folds: Fold[] = [];
    for (const provider of providers) folds.push(...(await provider.provide(text)));
    if (serial !== this.languageSerial) return;
    const next = folds.filter((fold) => fold.start >= 1 && fold.end >= fold.start && fold.end <= this.doc.lineCount);
    if (sameFolds(this.providedFolds, next)) return;
    this.providedFolds = next;
    this.paint();
  }

  private async loadSemantic(serial = this.languageSerial) {
    const providers = semanticProvidersFor(this.options.languageId);
    if (providers.length === 0) {
      if (this.semantic.length > 0) {
        this.semantic = [];
        this.paint();
      }
      return;
    }
    const text = this.doc.toString();
    const visible = this.visibleOffsets();
    const tokens: { from: number; to: number; type: string }[] = [];
    for (const provider of providers) {
      tokens.push(...(await provider.provide({ text, from: visible.from, to: visible.to, languageId: this.options.languageId })));
    }
    if (serial !== this.languageSerial || sameTokens(this.semantic, tokens)) return;
    this.semantic = tokens;
    this.paint();
  }
}

function element(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function field(label: string): HTMLInputElement {
  const node = document.createElement("input");
  node.type = "text";
  node.className = "quark-find-input";
  node.placeholder = label;
  node.setAttribute("aria-label", label);
  node.spellcheck = false;
  return node;
}

function button(label: string, run: () => void): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = label;
  node.addEventListener("click", (event) => {
    event.preventDefault();
    run();
  });
  return node;
}

function toggle(icon: string, title: string): HTMLButtonElement {
  const node = iconButton(icon, title, () => {});
  node.classList.add("quark-find-toggle");
  node.setAttribute("aria-pressed", "false");
  return node;
}

function iconButton(icon: string, title: string, run: () => void, className = ""): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[icon] ?? ""}</svg>`;
  node.title = title;
  node.setAttribute("aria-label", title);
  node.addEventListener("click", (event) => {
    event.preventDefault();
    run();
  });
  return node;
}

const ICONS: Record<string, string> = {
  case: `<path d="m2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16"/><path d="M22 9v7"/><path d="M3.304 13h6.392"/><circle cx="18.5" cy="12.5" r="3.5"/>`,
  regex: `<path d="M17 3v10"/><path d="m12.67 5.5 8.66 5"/><path d="m12.67 10.5 8.66-5"/><path d="M9 17a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2z"/>`,
  word: `<circle cx="7" cy="12" r="3"/><path d="M10 9v6"/><circle cx="17" cy="12" r="3"/><path d="M14 7v8"/><path d="M22 17v1c0 .5-.5 1-1 1H3c-.5 0-1-.5-1-1v-1"/>`,
  down: `<path d="m6 9 6 6 6-6"/>`,
  up: `<path d="m18 15-6-6-6 6"/>`,
  x: `<path d="M18 6 6 18"/><path d="m6 6 12 12"/>`,
  replace: `<path d="M14 4a1 1 0 0 1 1-1"/><path d="M15 10a1 1 0 0 1-1-1"/><path d="M21 4a1 1 0 0 0-1-1"/><path d="M21 9a1 1 0 0 1-1 1"/><path d="m3 7 3 3 3-3"/><path d="M6 10V5a2 2 0 0 1 2-2h2"/><rect x="3" y="14" width="7" height="7" rx="1"/>`,
  replaceAll: `<path d="M14 14a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1"/><path d="M14 4a1 1 0 0 1 1-1"/><path d="M15 10a1 1 0 0 1-1-1"/><path d="M19 14a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1"/><path d="M21 4a1 1 0 0 0-1-1"/><path d="M21 9a1 1 0 0 1-1 1"/><path d="m3 7 3 3 3-3"/><path d="M6 10V5a2 2 0 0 1 2-2h2"/><rect x="3" y="14" width="7" height="7" rx="1"/>`,
  select: `<path d="M21 5H3"/><path d="M10 12H3"/><path d="M10 19H3"/><circle cx="17" cy="15" r="3"/><path d="m21 19-1.9-1.9"/>`,
  scope: `<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/><path d="M8 21H5a2 2 0 0 1-2-2v-3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>`,
};

const DARK_TOKENS: Record<string, string> = {
  keyword: "#c678dd",
  string: "#98c379",
  number: "#d19a66",
  comment: "#5c6370",
  function: "#61afef",
  type: "#e5c07b",
  operator: "#56b6c2",
  attribute: "#e06c75",
  variable: "#abb2bf",
  punctuation: "#abb2bf",
  atom: "#d19a66",
  caret: "#528bff",
};

const LIGHT_TOKENS: Record<string, string> = {
  keyword: "#a626a4",
  string: "#50a14f",
  number: "#986801",
  comment: "#a0a1a7",
  function: "#4078f2",
  type: "#c18401",
  operator: "#0184bc",
  attribute: "#e45649",
  variable: "#383a42",
  punctuation: "#383a42",
  atom: "#986801",
  caret: "#4078f2",
};

function completionTrigger(text: string, from: number, triggers: string[] | undefined): string | null {
  const chars = triggers ?? [".", ":", "<"];
  const previous = text[from - 1];
  if (previous && chars.includes(previous)) return previous;
  return null;
}

function newlineCount(text: string): number {
  let count = 0;
  for (const char of text) if (char === "\n") count += 1;
  return count;
}

function sameDiagnostics(left: Diagnostic[], right: Diagnostic[]): boolean {
  return left.length === right.length && left.every((item, index) => {
    const other = right[index];
    return other && item.from === other.from && item.to === other.to && item.message === other.message && item.severity === other.severity;
  });
}

function sameInlays(left: { offset: number; text: string }[], right: { offset: number; text: string }[]): boolean {
  return left.length === right.length && left.every((item, index) => item.offset === right[index]?.offset && item.text === right[index]?.text);
}

function sameFolds(left: Fold[], right: Fold[]): boolean {
  return left.length === right.length && left.every((item, index) => item.start === right[index]?.start && item.end === right[index]?.end);
}

function sameTokens(left: { from: number; to: number; type: string }[], right: { from: number; to: number; type: string }[]): boolean {
  return left.length === right.length && left.every((item, index) => item.from === right[index]?.from && item.to === right[index]?.to && item.type === right[index]?.type);
}

function sameTokenState(left: TokenState, right: TokenState): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => left[key] === right[key]);
}

function diagnosticTitle(diagnostic: Diagnostic): string {
  const source = diagnostic.source ? `${diagnostic.source}: ` : "";
  const code = diagnostic.code ? ` (${diagnostic.code})` : "";
  return `${source}${diagnostic.message}${code}`;
}

function pressed(node: HTMLButtonElement): boolean {
  return node.getAttribute("aria-pressed") === "true";
}

function clampLine(value: number, length: number): number {
  return Math.min(length, Math.max(0, value));
}

function overlap(from: number, to: number, start: number, end: number): boolean {
  return from < end && start < to;
}

const CSS_LANGUAGES = new Set(["css", "sass", "scss", "less", "stylus"]);

function cssLanguage(languageId: string): boolean {
  return CSS_LANGUAGES.has(languageId);
}

function colorMarks(text: string, spans: TokenSpan[], cssLine: boolean): ParsedColor[] {
  const marks: ParsedColor[] = [];
  const seen = new Set<number>();
  if (cssLine) {
    for (const color of colorsInCss(text)) {
      marks.push(color);
      seen.add(color.from);
    }
  }
  for (const span of spans) {
    if (span.type !== "atom" || seen.has(span.from)) continue;
    const raw = text.slice(span.from, span.to);
    const parsed = parseColor(raw);
    if (!parsed || parsed.end !== raw.length) continue;
    marks.push({ from: span.from, to: span.to, rgba: parsed.rgba, form: parsed.form });
  }
  return marks;
}

function clampUnit(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function displayText(text: string, whitespace: boolean): string {
  if (!whitespace) return text;
  return text.replace(/ /g, "·").replace(/\t/g, "→");
}

function guideCount(text: string, tabSize: number): number {
  let width = 0;
  for (const char of text) {
    if (char === " ") width += 1;
    else if (char === "\t") width += tabSize;
    else break;
  }
  return Math.floor(width / Math.max(1, tabSize));
}

function outdent(text: string, unit: string, tabSize: number): string {
  if (text.startsWith(unit)) return text.slice(unit.length);
  if (text.startsWith("\t")) return text.slice(1);
  return text.replace(new RegExp(`^ {1,${tabSize}}`), "");
}

function gutterWidth(): number {
  return 72;
}

let canvas: HTMLCanvasElement | null = null;

function measureWidth(text: string, font: string): number {
  canvas ??= document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return text.length * 8;
  context.font = font;
  return context.measureText(text).width;
}

function offsetFromX(text: string, x: number, font: string, tabSize: number): number {
  let cursor = 0;
  let previous = 0;
  while (cursor < text.length) {
    const next = text.charCodeAt(cursor) >= 0xd800 && text.charCodeAt(cursor) <= 0xdbff ? cursor + 2 : cursor + 1;
    const width = measureWidth(expandTabs(text.slice(0, next), tabSize), font);
    if (previous + (width - previous) / 2 > x) return cursor;
    previous = width;
    cursor = next;
  }
  return text.length;
}

function expandTabs(text: string, tabSize: number): string {
  let out = "";
  let column = 0;
  for (const char of text) {
    if (char === "\t") {
      const size = tabSize - (column % tabSize);
      out += " ".repeat(size);
      column += size;
    } else {
      out += char;
      column += 1;
    }
  }
  return out;
}

function completionItems(result: unknown): { label?: string; insertText?: string; detail?: string; textEdit?: { newText?: string } }[] {
  if (Array.isArray(result)) return result as { label?: string }[];
  if (result && typeof result === "object" && "items" in result && Array.isArray(result.items)) return result.items as { label?: string }[];
  return [];
}

function inlayItems(text: string, result: unknown): { offset: number; text: string }[] {
  if (!Array.isArray(result)) return [];
  const hints = [];
  for (const item of result.slice(0, 200)) {
    if (!item || typeof item !== "object") continue;
    const hint = item as { position?: { line?: number; character?: number }; label?: unknown; paddingLeft?: boolean; paddingRight?: boolean };
    if (!hint.position || typeof hint.position.line !== "number" || typeof hint.position.character !== "number") continue;
    let label = hintLabel(hint.label);
    if (!label) continue;
    if (hint.paddingLeft) label = ` ${label}`;
    if (hint.paddingRight) label = `${label} `;
    hints.push({ offset: offsetAt(text, hint.position.line, hint.position.character), text: label });
  }
  return hints;
}

function hintLabel(label: unknown): string {
  if (typeof label === "string") return label;
  if (!Array.isArray(label)) return "";
  return label
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "value" in part) return String((part as { value?: unknown }).value ?? "");
      return "";
    })
    .join("");
}

function signatureLabel(result: unknown): string {
  if (!result || typeof result !== "object") return "";
  const help = result as { signatures?: { label?: string }[]; activeSignature?: number };
  const signatures = help.signatures ?? [];
  const signature = signatures[Math.min(Math.max(help.activeSignature ?? 0, 0), signatures.length - 1)];
  return signature?.label ?? "";
}

function markup(result: unknown): string {
  if (!result || typeof result !== "object" || !("contents" in result)) return "";
  return markupValue((result as { contents: unknown }).contents);
}

function markupValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map((item) => markupValue(item)).filter(Boolean).join("\n");
  if (value && typeof value === "object" && "value" in value) return String(value.value ?? "");
  return "";
}

function offsetAt(text: string, line: number, character: number): number {
  let current = 0;
  let offset = 0;
  while (current < line && offset < text.length) {
    const next = text.indexOf("\n", offset);
    if (next < 0) return text.length;
    offset = next + 1;
    current += 1;
  }
  return Math.min(text.length, offset + character);
}

function expandEmmet(abbreviation: string, languageId: string): string | null {
  const syntax = languageId === "css" ? "css" : "html";
  try {
    const expanded = expandAbbreviation(abbreviation, { syntax });
    if (!expanded || expanded.trim() === abbreviation.trim()) return null;
    return expanded;
  } catch {
    return null;
  }
}
