import expandAbbreviation from "emmet";
import { lspRequest } from "$lib/api";
import { commandForChord, editorCommands, eventChord } from "$lib/keybindings";
import { pathToUri } from "$lib/lsp/uri";
import { copyLines, deleteLines, indentDeleteStart, insertLine, joinLines, type Change } from "./commands";
import { diagnosticsFromReport, mergeDiagnostics, type ReportedDiagnostic } from "./diagnostics";
import { Document } from "./document";
import {
  autoClose,
  commonEdit,
  enterEdit,
  foldableLines,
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
import { HeightMap } from "./heightmap";
import { History, type HistoryKind, type HistoryResult } from "./history";
import { jsonDiagnostics } from "./languages/json";
import { tokenizerFor } from "./languages";
import {
  caretFromPoint,
  caretRect,
  clientRectsBetween,
  domPoint,
  expandTabs,
  localFromDom,
  measureWidth,
  offsetFromX,
  visualLines,
} from "./measure";
import { AutoScroller, type DragState } from "./pointer";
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
  addCursorVertical,
  addRange,
  clampSelection,
  collapseToPrimary,
  expandSelection,
  extendByUnit,
  lineRangeAt,
  mapSelection,
  moveByCharacter,
  moveByWord,
  moveToDocumentEdge,
  moveToLineEdge,
  moveVertical,
  normalizeSelection,
  primaryRange,
  rangeEdges,
  rectangularSelection,
  sameSelection,
  selectAll,
  selectionOf,
  selectionPieces,
  smartHome,
  unitRangeAt,
  wordRangeAt,
  wordStep,
  type Range,
  type Selection,
  type SelectionUnit,
} from "./selection";
import { expandTemplate, snippetsFor } from "./snippets";
import { colorsInCss, formatColor, hsvToRgb, parseColor, rgbToHsv, rgbaCss, type ColorForm, type ParsedColor } from "./color";
import { behaviorOf, copyTokenState, startTokenState, tokenizeLine, type LanguageBehavior, type TokenSpan, type TokenState, type Tokenizer } from "./stream";
import { columnOf, stepBackward, stepForward } from "./text";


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
  "edit.deleteLine": "deleteLine",
  "edit.copyLineUp": "copyLineUp",
  "edit.copyLineDown": "copyLineDown",
  "edit.insertLineBelow": "insertLineBelow",
  "edit.insertLineAbove": "insertLineAbove",
  "edit.addCursorAbove": "addCursorAbove",
  "edit.addCursorBelow": "addCursorBelow",
  "edit.selectAllOccurrences": "selectAllOccurrences",
  "edit.selectLine": "selectLine",
  "edit.expandSelection": "expandSelection",
  "edit.shrinkSelection": "shrinkSelection",
  "edit.jumpToBracket": "jumpToBracket",
  "edit.joinLines": "joinLines",
  "edit.cursorUndo": "cursorUndo",
  "edit.scrollLineUp": "scrollLineUp",
  "edit.scrollLineDown": "scrollLineDown",
  "edit.indent": "indent",
  "edit.outdent": "outdent",
};

const REPEATABLE = new Set([
  "moveUp",
  "moveDown",
  "deleteLine",
  "copyLineUp",
  "copyLineDown",
  "insertLineBelow",
  "insertLineAbove",
  "addCursorAbove",
  "addCursorBelow",
  "selectNext",
  "expandSelection",
  "shrinkSelection",
  "joinLines",
  "cursorUndo",
  "scrollLineUp",
  "scrollLineDown",
  "indent",
  "outdent",
  "findNext",
  "findPrevious",
]);

type RowRecord = { el: HTMLElement; code: HTMLElement; key: string };
type Clip = { text: string; pieces: string[]; linewise: boolean };
type SelectionOptions = { scroll?: boolean; keepGoals?: boolean; keepStack?: boolean; recordCursor?: boolean };

export class EngineView {
  readonly root: HTMLElement;
  readonly scrollDOM: HTMLElement;
  private readonly scroller: HTMLElement;
  private readonly space: HTMLElement;
  private readonly windowPane: HTMLElement;
  private readonly selectionLayer: HTMLElement;
  private readonly caretLayer: HTMLElement;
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
  private goals: number[] | null = null;
  private query: SearchQuery = { search: "", replace: "", caseSensitive: false, regexp: false, wholeWord: false };
  private folds: Fold[] = [];
  private providedFolds: Fold[] = [];
  private readonly findCount = element("span", "qe-find-count");
  private findWithin: { from: number; to: number } | null = null;
  private snippet: { stops: number[]; index: number } | null = null;
  private snippetNav = false;
  private syncingInput = false;
  private rectangular = false;
  private rectHold = false;
  private rectAnchorColumn = 0;
  private rectHeadColumn = 0;
  private semantic: { from: number; to: number; type: string }[] = [];
  private currentMatch: { from: number; to: number } | null = null;
  private formatting = false;
  private semanticTimer = 0;
  private heights: HeightMap;
  private states: TokenState[] = [];
  private depths: number[] = [];
  private rows = new Map<number, RowRecord>();
  private dirty = 1;
  private composing = false;
  private drag: DragState | null = null;
  private dragPointer: { x: number; y: number } | null = null;
  private readonly autoScroll: AutoScroller;
  private clicks = { count: 0, time: 0, x: 0, y: 0 };
  private dropCaret: HTMLElement | null = null;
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
  private path = "";
  private languageSerial = 0;
  private trackedHeads: number[] | null = null;
  private expandStack: Selection[] = [];
  private cursorHistory: Selection[] = [];
  private clip: Clip | null = null;
  private focused = false;
  private paintedScroll = { top: -1, left: -1 };
  private searchCache: { key: string; matches: { from: number; to: number }[] } | null = null;
  private syntaxCache: { version: number; marks: Diagnostic[] } | null = null;
  private reportCache: { version: number; source: readonly ReportedDiagnostic[]; marks: Diagnostic[] } | null = null;
  private bracketCache: { version: number; head: number; result: { from: number; to: number } | null } | null = null;
  private minimapKey = "";
  private codeLeft = 0;
  private codeLeftKey = "";
  private wordSelected = false;

  constructor(parent: HTMLElement, text: string, options: EngineOptions, handlers: EngineHandlers) {
    this.options = options;
    this.handlers = handlers;
    this.doc = new Document(text);
    this.path = options.path;
    this.heights = new HeightMap(this.doc.lineCount, this.lineHeight());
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
    this.selectionLayer = element("div", "qe-layer qe-selection-layer");
    this.caretLayer = element("div", "qe-layer qe-caret-layer");
    this.selectionLayer.setAttribute("aria-hidden", "true");
    this.caretLayer.setAttribute("aria-hidden", "true");
    this.input = document.createElement("textarea");
    this.input.className = "qe-input";
    this.input.setAttribute("aria-label", "Editor");
    this.input.setAttribute("aria-multiline", "true");
    this.input.autocomplete = "off";
    this.input.spellcheck = false;
    this.input.setAttribute("autocorrect", "off");
    this.input.setAttribute("autocapitalize", "off");
    this.input.wrap = "off";
    this.popup = element("div", "qe-popup");
    this.hover = element("div", "qe-hover");
    this.signature = element("div", "qe-signature");
    this.minimap = document.createElement("canvas");
    this.minimap.className = "qe-minimap";
    this.buildFindBar();
    this.space.append(this.selectionLayer, this.windowPane, this.caretLayer);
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
    this.autoScroll = new AutoScroller(this.scroller, () => this.lineHeight(), (x, y) => this.dragTo(x, y));
    this.listen(this.root, "keydown", (event) => this.onKey(event as KeyboardEvent));
    this.listen(this.input, "beforeinput", (event) => this.onBeforeInput(event as InputEvent));
    this.listen(this.input, "input", () => this.onInput());
    this.listen(this.input, "compositionstart", () => this.onCompositionStart());
    this.listen(this.input, "compositionupdate", () => this.sizeComposition());
    this.listen(this.input, "compositionend", (event) => this.onCompositionEnd(event as CompositionEvent));
    this.listen(this.input, "paste", (event) => this.onPaste(event as ClipboardEvent));
    this.listen(this.input, "copy", (event) => this.onCopy(event as ClipboardEvent, false));
    this.listen(this.input, "cut", (event) => this.onCopy(event as ClipboardEvent, true));
    this.listen(this.scroller, "scroll", () => {
      if (this.scroller.scrollTop === this.paintedScroll.top && this.scroller.scrollLeft === this.paintedScroll.left) return;
      this.paint();
      this.report();
      window.clearTimeout(this.semanticTimer);
      this.semanticTimer = window.setTimeout(() => void this.loadSemantic(), 80);
    });
    this.listen(this.scroller, "pointerdown", (event) => this.onPointerDown(event as PointerEvent));
    this.listen(this.scroller, "pointermove", (event) => this.onPointerMove(event as PointerEvent));
    this.listen(this.scroller, "pointerup", (event) => this.onPointerUp(event as PointerEvent));
    this.listen(this.scroller, "pointercancel", () => this.endDrag());
    this.listen(this.scroller, "lostpointercapture", () => {
      if (this.drag) this.endDrag();
    });
    this.listen(this.scroller, "pointerleave", () => window.clearTimeout(this.hoverTimer));
    this.listen(this.scroller, "dragover", (event) => this.onExternalDragOver(event as DragEvent));
    this.listen(this.scroller, "drop", (event) => this.onExternalDrop(event as DragEvent));
    this.listen(this.scroller, "dragleave", () => this.hideDropCaret());
    this.listen(this.minimap, "mousedown", (event) => this.onMinimap(event as MouseEvent));
    this.listen(this.input, "focus", () => {
      this.focused = true;
      this.root.classList.add("is-focused");
      this.drawLayers();
      this.handlers.onFocus();
    });
    this.listen(this.input, "blur", () => {
      this.focused = false;
      this.root.classList.remove("is-focused");
      this.history.seal();
      this.drawLayers();
    });
    this.listen(window, "blur", () => this.endDrag());
    this.applyTheme();
    this.paint();
    this.report();
    this.scheduleLanguage();
  }

  destroy() {
    window.clearTimeout(this.hintTimer);
    window.clearTimeout(this.hoverTimer);
    window.clearTimeout(this.completionTimer);
    window.clearTimeout(this.semanticTimer);
    this.autoScroll.stop();
    for (const [target, type, listener] of this.listeners) target.removeEventListener(type, listener);
    this.root.remove();
  }

  focus() {
    this.input.focus({ preventScroll: true });
  }

  setHandlers(handlers: EngineHandlers) {
    this.handlers = handlers;
  }

  setOptions(options: EngineOptions) {
    const retokenize = options.languageId !== this.options.languageId || options.tokenizer !== this.options.tokenizer;
    const remeasure =
      options.fontSize !== this.options.fontSize ||
      options.fontFamily !== this.options.fontFamily ||
      options.wordWrap !== this.options.wordWrap ||
      options.tabSize !== this.options.tabSize;
    const restyle = options.theme !== this.options.theme || options.showWhitespace !== this.options.showWhitespace;
    this.options = options;
    this.applyTheme();
    if (retokenize) {
      this.states = [];
      this.depths = [];
      this.dirty = 1;
    }
    if (remeasure) this.resetHeights();
    if (retokenize || remeasure || restyle) this.clearRows();
    this.minimapKey = "";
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
      this.depths = [];
      this.dirty = 1;
      this.folds = [];
      this.providedFolds = [];
      this.snippet = null;
      this.semantic = [];
      this.expandStack = [];
      this.cursorHistory = [];
      this.resetHeights();
      this.clearRows();
      this.selection = mode === "preserve" ? clampSelection(this.doc, this.selection) : selectionOf(0);
    }
    if (mode === "restore") this.restoreCursor(head, scrollTop);
    else if (mode === "line") this.revealLine(line);
    else if (mode === "start") this.selection = selectionOf(0);
    this.paint();
    this.report();
  }

  revealLine(line: number) {
    const info = this.doc.line(line);
    this.unfoldAt(info.number);
    this.selection = selectionOf(info.from);
    this.goals = null;
    this.scrollToLine(info.number, "center");
    this.paint();
    this.focus();
  }

  restoreCursor(head: number, scrollTop: number) {
    const offset = Math.min(Math.max(0, Math.round(head)), this.doc.length);
    this.selection = selectionOf(offset);
    this.space.style.height = `${this.contentHeight()}px`;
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
    const head = primaryRange(this.selection).head;
    if (action === "undo") this.undo(false);
    else if (action === "redo") this.undo(true);
    else if (action === "selectAll") this.setSelection(selectAll(this.doc), { scroll: false });
    else if (action === "find") this.openFind(false);
    else if (action === "replace") this.openFind(true);
    else if (action === "gotoLine") this.openGoto();
    else if (action === "comment") this.applyLineEdits(toggleCommentText(this.doc, this.selection, this.behavior()));
    else if (action === "duplicate" || action === "copyLineDown") this.runCommand(copyLines(this.doc, this.selection, 1));
    else if (action === "copyLineUp") this.runCommand(copyLines(this.doc, this.selection, -1));
    else if (action === "deleteLine") this.runCommand(deleteLines(this.doc, this.selection));
    else if (action === "insertLineBelow") this.runCommand(insertLine(this.doc, this.selection, 1));
    else if (action === "insertLineAbove") this.runCommand(insertLine(this.doc, this.selection, -1));
    else if (action === "joinLines") this.runCommand(joinLines(this.doc, this.selection));
    else if (action === "moveUp") this.moveLines(-1);
    else if (action === "moveDown") this.moveLines(1);
    else if (action === "indent") this.shiftIndent(1, true);
    else if (action === "outdent") this.shiftIndent(-1, true);
    else if (action === "findNext") this.find(1);
    else if (action === "findPrevious") this.find(-1);
    else if (action === "selectNext") this.selectNext();
    else if (action === "selectAllOccurrences") this.selectAllOccurrences();
    else if (action === "selectLine") this.selectLines();
    else if (action === "addCursorAbove" || action === "addCursorBelow") {
      const hidden = (line: number) => this.hidden(line);
      this.setSelection(addCursorVertical(this.doc, this.selection, action === "addCursorAbove" ? -1 : 1, this.options.tabSize, hidden));
    } else if (action === "expandSelection") this.expandSelection();
    else if (action === "shrinkSelection") this.shrinkSelection();
    else if (action === "jumpToBracket") this.jumpToBracket();
    else if (action === "cursorUndo") this.cursorUndo();
    else if (action === "scrollLineUp") this.scroller.scrollTop -= this.lineHeight();
    else if (action === "scrollLineDown") this.scroller.scrollTop += this.lineHeight();
    else if (action === "fold") this.foldAt(this.doc.lineAt(head).number);
    else if (action === "unfold") this.unfoldAt(this.doc.lineAt(head).number);
    else if (action === "foldAll") this.foldAll();
    else if (action === "unfoldAll") {
      this.folds = [];
      this.applyFoldHeights();
      this.paint();
    } else if (action === "complete") void this.loadCompletions(true);
    else if (action === "cut") await this.copy(true);
    else if (action === "copy") await this.copy(false);
    else if (action === "paste") await this.paste();
    if (action !== "find" && action !== "replace" && action !== "gotoLine") this.focus();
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

  private contentHeight(): number {
    return this.heights.total + this.lineHeight() * 2;
  }

  private resetHeights() {
    this.heights.reset(this.doc.lineCount, this.lineHeight());
    this.applyFoldHeights();
  }

  private applyFoldHeights() {
    const height = this.lineHeight();
    for (let line = 1; line <= this.heights.length; line += 1) {
      if (this.hidden(line)) this.heights.set(line, 0);
      else if (this.heights.get(line) === 0) this.heights.set(line, height);
    }
  }

  private hidden(line: number): boolean {
    for (const fold of this.folds) if (line > fold.start && line <= fold.end) return true;
    return false;
  }

  private tokenizer(): Tokenizer | null {
    return this.options.tokenizer ?? tokenizerFor(this.options.languageId);
  }

  private clearRows() {
    this.windowPane.replaceChildren();
    this.rows.clear();
  }

  private invalidate(line: number) {
    this.states.splice(line);
    this.depths.splice(line);
    this.dirty = Math.min(this.dirty, line);
  }

  private viewportLines(overscan = 6): { from: number; to: number } {
    const height = this.scroller.clientHeight || this.lineHeight() * 40;
    const top = this.scroller.scrollTop;
    const first = this.heights.lineAtY(top);
    const last = this.heights.lineAtY(top + height);
    return { from: Math.max(1, first - overscan), to: Math.min(this.doc.lineCount, last + overscan) };
  }

  private paint() {
    if (this.heights.length !== this.doc.lineCount) this.resetHeights();
    this.root.style.setProperty("--qe-line", `${this.lineHeight()}px`);
    this.root.style.setProperty("--qe-digits", String(Math.max(2, String(this.doc.lineCount).length)));
    this.space.style.height = `${this.contentHeight()}px`;
    const { from, to } = this.viewportLines();
    const tokenizer = this.tokenizer();
    const diagnostics = this.diagnosticMarks();
    const matches = this.searchResults();
    const head = primaryRange(this.selection).head;
    this.currentMatch = matches.find((match) => head >= match.from && head <= match.to) ?? null;
    this.showFindCount(matches);
    const activeLine = this.doc.lineAt(head).number;
    const brackets = this.bracketSet();
    const keep = new Set<number>();
    for (let number = from; number <= to; number += 1) {
      if (this.hidden(number)) continue;
      keep.add(number);
      this.renderLine(number, tokenizer, diagnostics, matches, number === activeLine, brackets);
    }
    for (const [number, row] of this.rows) {
      if (keep.has(number)) continue;
      row.el.remove();
      this.rows.delete(number);
    }
    this.measure();
    this.paintedScroll = { top: this.scroller.scrollTop, left: this.scroller.scrollLeft };
    this.placeRuler();
    this.paintMinimap();
    this.drawLayers();
    this.repositionColor();
  }

  private renderLine(
    number: number,
    tokenizer: Tokenizer | null,
    diagnostics: Diagnostic[],
    matches: { from: number; to: number }[],
    active: boolean,
    brackets: { opens: Set<string>; closes: Set<string> },
  ) {
    const line = this.doc.line(number);
    let spans: TokenSpan[] = [];
    let before: TokenState = {};
    let depths = new Map<number, number>();
    let depthKey = "";
    if (tokenizer) {
      before = this.stateBefore(number, tokenizer);
      const startDepth = this.depths[number - 1] ?? 0;
      const colored = tokenizeLine(tokenizer, before, line.text);
      spans = colored.spans;
      const counted = bracketDepths(line.text, spans, startDepth, brackets);
      depths = counted.depths;
      if (this.states.length <= number) {
        this.states[number] = copyTokenState(tokenizer, colored.state);
        this.depths[number] = counted.end;
      }
      depthKey = `${startDepth}|${stateKey(before)}`;
    }
    const cssLine = cssLanguage(this.options.languageId) || before.mode === "style" || before.mode === "styleAttr";
    const lineDiagnostics = diagnostics.filter((mark) => mark.from <= line.to && mark.to >= line.from);
    const lineMatches = matchesIn(matches, line.from, line.to);
    const inlays = this.inlays.filter((hint) => hint.offset >= line.from && hint.offset <= line.to);
    const semantic = this.semantic.filter((span) => span.from < line.to && span.to > line.from);
    const folded = this.folds.some((item) => item.start === number);
    const foldable = folded || this.canFold(number);
    const current = this.currentMatch && this.currentMatch.from <= line.to && this.currentMatch.to >= line.from ? this.currentMatch : null;
    const breakpoint = this.options.breakpointLines.includes(number);
    const blame = active && this.options.blame && line.text.trim() ? this.options.blame : "";
    const base = line.from;
    const key = [
      line.text,
      depthKey,
      cssLine ? 1 : 0,
      lineDiagnostics.map((mark) => `${mark.from - base}:${mark.to - base}:${mark.severity}:${mark.message}`).join(","),
      lineMatches.map((match) => `${match.from - base}:${match.to - base}`).join(","),
      current ? `${current.from - base}:${current.to - base}` : "",
      inlays.map((hint) => `${hint.offset - base}:${hint.text}`).join(","),
      semantic.map((span) => `${span.from - base}:${span.to - base}:${span.type}`).join(","),
      folded ? 2 : foldable ? 1 : 0,
      breakpoint ? 1 : 0,
      blame,
      this.options.showWhitespace ? 1 : 0,
    ].join("\u0001");
    const top = `${this.heights.offsetOf(number)}px`;
    const existing = this.rows.get(number);
    if (existing && existing.key === key) {
      if (existing.el.style.top !== top) existing.el.style.top = top;
      existing.el.classList.toggle("qe-active", active);
      existing.el.classList.toggle("qe-debug", this.options.stoppedLine === number);
      return;
    }
    const row = this.renderRow(line, spans, lineDiagnostics, lineMatches, current, inlays, semantic, depths, {
      folded,
      foldable,
      breakpoint,
      blame,
      cssLine,
    });
    row.el.style.top = top;
    row.el.classList.toggle("qe-active", active);
    row.el.classList.toggle("qe-debug", this.options.stoppedLine === number);
    if (existing) existing.el.replaceWith(row.el);
    else this.windowPane.append(row.el);
    this.rows.set(number, { ...row, key });
  }

  private stateBefore(line: number, tokenizer: Tokenizer): TokenState {
    if (!this.states[0]) {
      this.states[0] = startTokenState(tokenizer);
      this.depths[0] = 0;
    }
    const brackets = this.bracketSet();
    for (let cursor = this.states.length; cursor < line; cursor += 1) {
      const before = this.states[cursor - 1] ?? startTokenState(tokenizer);
      const text = this.doc.line(cursor).text;
      const colored = tokenizeLine(tokenizer, before, text);
      this.states[cursor] = copyTokenState(tokenizer, colored.state);
      this.depths[cursor] = bracketDepths(text, colored.spans, this.depths[cursor - 1] ?? 0, brackets).end;
    }
    return this.states[line - 1] ?? startTokenState(tokenizer);
  }

  private bracketSet(): { opens: Set<string>; closes: Set<string> } {
    const opens = new Set<string>();
    const closes = new Set<string>();
    for (const [open, close] of this.behavior().brackets ?? [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"],
    ]) {
      if ("([{".includes(open) && ")]}".includes(close)) {
        opens.add(open);
        closes.add(close);
      }
    }
    return { opens, closes };
  }

  private diagnosticMarks(): Diagnostic[] {
    const version = this.doc.version;
    if (!this.reportCache || this.reportCache.version !== version || this.reportCache.source !== this.options.diagnostics) {
      this.reportCache = { version, source: this.options.diagnostics, marks: diagnosticsFromReport(this.doc, this.options.diagnostics) };
    }
    if (this.options.languageId !== "json") return mergeDiagnostics(this.reportCache.marks, this.localDiagnostics);
    if (!this.syntaxCache || this.syntaxCache.version !== version) {
      this.syntaxCache = { version, marks: jsonDiagnostics(this.doc.toString()) };
    }
    return mergeDiagnostics(this.reportCache.marks, [...this.syntaxCache.marks, ...this.localDiagnostics]);
  }

  private searchResults(): { from: number; to: number }[] {
    if (!this.query.search || this.findBar.hidden) return [];
    const key = `${this.doc.version}\u0001${JSON.stringify(this.query)}`;
    if (this.searchCache?.key === key) return this.searchCache.matches;
    const matches = queryError(this.query) ? [] : searchMatches(this.doc.toString(), this.query);
    this.searchCache = { key, matches };
    return matches;
  }

  private matchingBracket(): { from: number; to: number } | null {
    const range = primaryRange(this.selection);
    if (range.anchor !== range.head) return null;
    const head = range.head;
    const version = this.doc.version;
    if (this.bracketCache && this.bracketCache.version === version && this.bracketCache.head === head) return this.bracketCache.result;
    const result = this.findMatchingBracket(head);
    this.bracketCache = { version, head, result };
    return result;
  }

  private findMatchingBracket(head: number): { from: number; to: number } | null {
    const isBracket = (code: number) => code === 40 || code === 41 || code === 91 || code === 93 || code === 123 || code === 125;
    if (!isBracket(this.doc.charCodeAt(head)) && !isBracket(this.doc.charCodeAt(head - 1))) return null;
    const line = this.doc.lineAt(head).number;
    const first = this.doc.line(Math.max(1, line - 3000));
    const last = this.doc.line(Math.min(this.doc.lineCount, line + 3000));
    const text = this.doc.slice(first.from, last.to);
    const tokenizer = this.tokenizer();
    const skipped = new Map<number, Uint8Array>();
    const skip = (index: number) => {
      if (!tokenizer) return false;
      const offset = first.from + index;
      const info = this.doc.lineAt(offset);
      let mask = skipped.get(info.number);
      if (!mask) {
        mask = new Uint8Array(info.text.length);
        const colored = tokenizeLine(tokenizer, this.stateBefore(info.number, tokenizer), info.text);
        for (const span of colored.spans) {
          if (span.type === "string" || span.type === "comment") mask.fill(1, span.from, span.to);
        }
        skipped.set(info.number, mask);
      }
      return mask[offset - info.from] === 1;
    };
    const found = matchBracket(text, head - first.from, skip);
    return found ? { from: found.from + first.from, to: found.to + first.from } : null;
  }

  private renderRow(
    line: { number: number; from: number; to: number; text: string },
    spans: TokenSpan[],
    marks: Diagnostic[],
    matches: { from: number; to: number }[],
    current: { from: number; to: number } | null,
    inlays: { offset: number; text: string }[],
    semantic: { from: number; to: number; type: string }[],
    depths: Map<number, number>,
    flags: { folded: boolean; foldable: boolean; breakpoint: boolean; blame: string; cssLine: boolean },
  ): { el: HTMLElement; code: HTMLElement } {
    const row = element("div", "qe-row");
    row.dataset.line = String(line.number);
    const gutter = element("div", "qe-gutter");
    const fold = document.createElement("span");
    fold.className = flags.foldable ? "qe-fold" : "qe-fold is-empty";
    fold.textContent = flags.folded ? "▸" : flags.foldable ? "▾" : "";
    fold.dataset.fold = String(line.number);
    if (flags.foldable) fold.title = flags.folded ? "Unfold" : "Fold";
    const point = document.createElement("span");
    point.className = flags.breakpoint ? "qe-bp is-set" : "qe-bp";
    point.dataset.breakpoint = String(line.number);
    const number = element("span", "qe-ln");
    number.textContent = String(line.number);
    gutter.append(fold, point, number);
    const code = element("div", "qe-code");
    const guides = guideCount(line.text, this.options.tabSize);
    for (let index = 0; index < guides; index += 1) {
      const guide = element("span", "qe-guide");
      guide.style.left = `${index * this.options.tabSize}ch`;
      code.append(guide);
    }
    this.fillCode(code, line, spans, marks, matches, current, inlays, semantic, depths, flags.cssLine);
    if (flags.folded) {
      const more = element("span", "qe-folded");
      more.textContent = "⋯";
      more.dataset.unfold = String(line.number);
      code.append(more);
    }
    if (flags.blame) {
      const blame = element("span", "qe-blame");
      blame.textContent = flags.blame;
      code.append(blame);
    }
    row.append(gutter, code);
    return { el: row, code };
  }

  private fillCode(
    code: HTMLElement,
    line: { from: number; to: number; text: string },
    spans: TokenSpan[],
    marks: Diagnostic[],
    matches: { from: number; to: number }[],
    current: { from: number; to: number } | null,
    inlays: { offset: number; text: string }[],
    semantic: { from: number; to: number; type: string }[],
    depths: Map<number, number>,
    cssLine: boolean,
  ) {
    const length = line.text.length;
    const cuts = new Set<number>([0, length]);
    const cut = (offset: number) => cuts.add(clampLine(offset, length));
    for (const span of spans) {
      cut(span.from);
      cut(span.to);
    }
    for (const mark of marks) {
      cut(mark.from - line.from);
      cut(mark.to - line.from);
    }
    for (const match of matches) {
      cut(match.from - line.from);
      cut(match.to - line.from);
    }
    for (const hint of inlays) cut(hint.offset - line.from);
    for (const span of semantic) {
      cut(span.from - line.from);
      cut(span.to - line.from);
    }
    for (const index of depths.keys()) {
      cut(index);
      cut(index + 1);
    }
    const colors = colorMarks(line.text, spans, cssLine);
    for (const color of colors) cut(color.from);
    const points = [...cuts].sort((left, right) => left - right);
    for (let index = 0; index < points.length; index += 1) {
      const at = points[index] ?? 0;
      for (const hint of inlays) {
        if (hint.offset - line.from !== at) continue;
        const node = element("span", "qe-inlay");
        node.textContent = hint.text;
        code.append(node);
      }
      const next = points[index + 1];
      if (next === undefined || next <= at) continue;
      const absoluteFrom = line.from + at;
      const absoluteTo = line.from + next;
      const classes = ["qe-token"];
      const semanticSpan = semantic.find((span) => span.from <= absoluteFrom && span.to >= absoluteTo);
      const type = semanticSpan?.type ?? spans.find((span) => span.from <= at && span.to > at)?.type;
      if (type) classes.push(`qe-${type}`);
      const diagnostic = marks.find((mark) => mark.message && overlap(mark.from, mark.to, absoluteFrom, absoluteTo));
      if (diagnostic) classes.push(diagnostic.severity === "warning" ? "qe-warning" : diagnostic.severity === "info" || diagnostic.severity === "hint" ? "qe-info" : "qe-error");
      if (current && overlap(current.from, current.to, absoluteFrom, absoluteTo)) classes.push("qe-search-current");
      else if (matches.some((match) => overlap(match.from, match.to, absoluteFrom, absoluteTo))) classes.push("qe-search");
      const depth = next === at + 1 ? depths.get(at) : undefined;
      if (depth !== undefined) classes.push(`qe-depth-${depth}`);
      const node = element("span", classes.join(" "));
      node.dataset.from = String(at);
      node.dataset.to = String(next);
      const color = colors.find((item) => item.from === at);
      if (color) node.append(this.colorSwatch(color));
      node.append(document.createTextNode(displayText(line.text.slice(at, next), this.options.showWhitespace)));
      if (diagnostic?.message) node.title = diagnosticTitle(diagnostic);
      code.append(node);
    }
  }

  private measure() {
    const sample = this.rows.values().next().value as RowRecord | undefined;
    const leftKey = `${Math.max(2, String(this.doc.lineCount).length)}|${this.options.fontSize}|${this.options.fontFamily}`;
    if (sample && (this.codeLeft === 0 || this.codeLeftKey !== leftKey)) {
      this.codeLeft = sample.code.offsetLeft;
      this.codeLeftKey = leftKey;
    }
    if (!this.options.wordWrap) return;
    let changed = false;
    for (const [number, row] of this.rows) {
      const measured = Math.max(this.lineHeight(), row.el.offsetHeight);
      if (Math.abs(this.heights.get(number) - measured) > 0.5) {
        this.heights.set(number, measured);
        changed = true;
      }
    }
    if (!changed) return;
    for (const [number, row] of this.rows) row.el.style.top = `${this.heights.offsetOf(number)}px`;
    this.space.style.height = `${this.contentHeight()}px`;
  }

  private placeRuler() {
    let ruler = this.space.querySelector(".qe-ruler");
    if (!this.options.showRuler) {
      ruler?.remove();
      return;
    }
    const node = ruler instanceof HTMLElement ? ruler : element("div", "qe-ruler");
    if (!node.isConnected) this.space.append(node);
    node.style.left = `${this.codeLeftEdge() + this.charWidth() * this.options.rulerColumn}px`;
  }

  private codeLeftEdge(): number {
    if (this.codeLeft > 0) return this.codeLeft;
    const digits = Math.max(2, String(this.doc.lineCount).length);
    return 64 + 18 + Math.max(0, digits - 2.5) * this.charWidth();
  }

  private paintMinimap() {
    if (!this.options.minimap) return;
    const width = 64;
    const height = Math.max(this.root.clientHeight, 1);
    const key = `${this.doc.version}|${height}|${this.options.theme.editorForeground}|${this.folds.length}`;
    if (key === this.minimapKey) return;
    this.minimapKey = key;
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
    context.globalAlpha = 0.45;
    const step = Math.max(1, Math.floor(lines / height));
    for (let number = 1; number <= lines; number += step) {
      const text = this.doc.line(number).text;
      const indent = /^[ \t]*/.exec(text)?.[0].length ?? 0;
      const length = Math.min(text.length, 120);
      if (length === indent) continue;
      const start = (Math.min(indent, 120) / 120) * (width - 4);
      context.fillRect(2 + start, (number - 1) * row, Math.max(2, ((length - indent) / 120) * (width - 4)), Math.max(row * step - 0.5, 1));
    }
  }

  private drawLayers() {
    const lineHeight = this.lineHeight();
    const selectionNodes: HTMLElement[] = [];
    const caretNodes: HTMLElement[] = [];
    const visible = this.visibleOffsets();
    const activeLines = new Set<number>();
    for (const range of this.selection.ranges) {
      if (range.anchor === range.head) activeLines.add(this.doc.lineAt(range.head).number);
    }
    for (const number of activeLines) {
      if (!this.rows.has(number)) continue;
      selectionNodes.push(this.lineBand("qe-line-active", number));
    }
    if (this.options.stoppedLine && this.rows.has(this.options.stoppedLine)) {
      selectionNodes.push(this.lineBand("qe-line-debug", this.options.stoppedLine));
    }
    for (const match of this.selectionMatches(visible)) {
      for (const box of this.rangeBoxes(match.from, match.to)) selectionNodes.push(this.box("qe-sel-match", box));
    }
    const bracket = this.matchingBracket();
    if (bracket) {
      for (const at of [bracket.from, bracket.to]) {
        for (const box of this.rangeBoxes(at, at + 1)) selectionNodes.push(this.box("qe-bracket-box", box));
      }
    }
    for (const range of this.selection.ranges) {
      const edges = rangeEdges(range);
      if (edges.from === edges.to || edges.to < visible.from || edges.from > visible.to) continue;
      for (const box of this.rangeBoxes(Math.max(edges.from, visible.from), Math.min(edges.to, visible.to), edges.to > visible.to)) {
        selectionNodes.push(this.box("qe-sel", box));
      }
    }
    const primary = primaryRange(this.selection).head;
    for (const range of this.selection.ranges) {
      if (range.head < visible.from || range.head > visible.to) continue;
      const coords = this.coordsAt(range.head);
      if (!coords) continue;
      if (!this.options.wordWrap && coords.left < this.scroller.scrollLeft + this.codeLeftEdge() - 1) continue;
      const caret = element("div", range.head === primary ? "qe-caret is-primary" : "qe-caret");
      caret.style.left = `${coords.left}px`;
      caret.style.top = `${coords.top}px`;
      caret.style.height = `${lineHeight}px`;
      caretNodes.push(caret);
    }
    if (this.dropCaret && this.drag?.kind === "move" && this.drag.drop !== null) caretNodes.push(this.dropCaret);
    this.selectionLayer.replaceChildren(...selectionNodes);
    this.caretLayer.replaceChildren(...caretNodes);
    this.placeInput();
  }

  private lineBand(className: string, line: number): HTMLElement {
    const band = element("div", className);
    band.style.top = `${this.heights.offsetOf(line)}px`;
    band.style.height = `${this.heights.get(line)}px`;
    return band;
  }

  private box(className: string, box: { left: number; top: number; width: number; height: number }): HTMLElement {
    const node = element("div", className);
    node.style.left = `${box.left}px`;
    node.style.top = `${box.top}px`;
    node.style.width = `${Math.max(0, box.width)}px`;
    node.style.height = `${box.height}px`;
    return node;
  }

  private selectionMatches(visible: { from: number; to: number }): { from: number; to: number }[] {
    if (this.selection.ranges.length !== 1) return [];
    const range = primaryRange(this.selection);
    const edges = rangeEdges(range);
    if (edges.from === edges.to || edges.to - edges.from > 200) return [];
    const needle = this.doc.slice(edges.from, edges.to);
    if (!/^[\p{L}\p{N}_$]+$/u.test(needle)) return [];
    const word = wordRangeAt(this.doc, edges.from);
    if (word.from !== edges.from || word.to !== edges.to) return [];
    const text = this.doc.slice(visible.from, visible.to);
    const found: { from: number; to: number }[] = [];
    const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}_$]/u.test(char);
    for (let index = text.indexOf(needle); index >= 0 && found.length < 500; index = text.indexOf(needle, index + needle.length)) {
      const from = visible.from + index;
      if (from === edges.from) continue;
      if (isWord(text[index - 1]) || isWord(text[index + needle.length])) continue;
      found.push({ from, to: from + needle.length });
    }
    return found;
  }

  private rangeBoxes(from: number, to: number, continues = false): { left: number; top: number; width: number; height: number }[] {
    const boxes: { left: number; top: number; width: number; height: number }[] = [];
    const lineHeight = this.lineHeight();
    const space = this.space.getBoundingClientRect();
    const spaceWidth = this.charWidth();
    const first = this.doc.lineAt(from).number;
    const last = this.doc.lineAt(to).number;
    for (let number = first; number <= last; number += 1) {
      const row = this.rows.get(number);
      if (!row || this.hidden(number)) continue;
      const line = this.doc.line(number);
      const start = Math.max(from, line.from) - line.from;
      const end = Math.min(to, line.to) - line.from;
      const pastEnd = to > line.to || (continues && number === last);
      const rowTop = this.heights.offsetOf(number);
      const rowRect = row.el.getBoundingClientRect();
      const codeRect = row.code.getBoundingClientRect();
      if (start < end) {
        const startPoint = domPoint(row.code, start, 1);
        const endPoint = domPoint(row.code, end, -1);
        if (!startPoint || !endPoint) continue;
        const rects = clientRectsBetween(startPoint, endPoint);
        const visual = [...visualLines(rects, rowRect.top, lineHeight).entries()].sort((left, right) => left[0] - right[0]);
        visual.forEach(([index, span], position) => {
          const lastVisual = position === visual.length - 1;
          let right = span.right;
          if (!lastVisual) right = Math.max(right, codeRect.right);
          else if (pastEnd) right += spaceWidth;
          boxes.push({ left: span.left - space.left, top: rowTop + index * lineHeight, width: right - span.left, height: lineHeight });
        });
      } else if (pastEnd) {
        const coords = this.coordsAt(line.from + end);
        if (coords) boxes.push({ left: coords.left, top: coords.top, width: spaceWidth, height: lineHeight });
      }
    }
    return boxes;
  }

  private coordsAt(offset: number): { left: number; top: number } | null {
    const line = this.doc.lineAt(offset);
    const local = offset - line.from;
    const row = this.rows.get(line.number);
    const lineHeight = this.lineHeight();
    if (!row) {
      if (this.hidden(line.number)) return null;
      const width = measureWidth(expandTabs(line.text.slice(0, local), this.options.tabSize), this.font());
      return { left: this.codeLeftEdge() + width, top: this.heights.offsetOf(line.number) };
    }
    const space = this.space.getBoundingClientRect();
    const rowTop = this.heights.offsetOf(line.number);
    const point = domPoint(row.code, local, 1);
    if (!point) {
      const codeRect = row.code.getBoundingClientRect();
      return { left: codeRect.left - space.left, top: rowTop };
    }
    const rect = caretRect(point);
    if (!rect) return { left: row.code.getBoundingClientRect().left - space.left, top: rowTop };
    const rowRect = row.el.getBoundingClientRect();
    const index = Math.max(0, Math.floor(((rect.top + rect.bottom) / 2 - rowRect.top) / lineHeight));
    return { left: rect.left - space.left, top: rowTop + index * lineHeight };
  }

  private posAtCoords(clientX: number, clientY: number): { offset: number; line: number; column: number } {
    const scroller = this.scroller.getBoundingClientRect();
    const x = Math.min(Math.max(clientX, scroller.left + 1), scroller.left + Math.max(2, this.scroller.clientWidth) - 1);
    const y = Math.min(Math.max(clientY, scroller.top + 1), scroller.top + Math.max(2, this.scroller.clientHeight) - 1);
    const space = this.space.getBoundingClientRect();
    const contentY = y - space.top;
    if (contentY >= this.heights.total) {
      const last = this.doc.line(this.doc.lineCount);
      return this.position(this.doc.length, last.number);
    }
    const number = this.heights.lineAtY(Math.max(0, contentY));
    const line = this.doc.line(number);
    const row = this.rows.get(number);
    if (!row) {
      const local = offsetFromX(line.text, x - space.left - this.codeLeftEdge(), this.font(), this.options.tabSize);
      return this.position(line.from + local, number);
    }
    const codeRect = row.code.getBoundingClientRect();
    if (x < codeRect.left) return this.position(line.from, number);
    const rowRect = row.el.getBoundingClientRect();
    const lineHeight = this.lineHeight();
    const visualCount = Math.max(1, Math.round(rowRect.height / lineHeight));
    const visual = Math.min(visualCount - 1, Math.max(0, Math.floor((y - rowRect.top) / lineHeight)));
    const middle = rowRect.top + visual * lineHeight + lineHeight / 2;
    const hit = caretFromPoint(x, middle);
    if (hit && row.code.contains(hit.node)) {
      const local = localFromDom(row.code, hit.node, hit.offset);
      if (local !== null) return this.position(line.from + Math.min(local, line.text.length), number);
    }
    if (!this.options.wordWrap) {
      const local = offsetFromX(line.text, x - codeRect.left, this.font(), this.options.tabSize);
      return this.position(line.from + local, number);
    }
    return this.position(x > codeRect.left + codeRect.width / 2 ? line.to : line.from, number);
  }

  private position(offset: number, number: number): { offset: number; line: number; column: number } {
    const line = this.doc.line(number);
    return { offset, line: number, column: columnOf(line.text, offset - line.from, this.options.tabSize) };
  }

  private placeInput() {
    const head = primaryRange(this.selection).head;
    const coords = this.coordsAt(head);
    if (!coords) return;
    this.input.style.left = `${coords.left}px`;
    this.input.style.top = `${coords.top}px`;
    this.input.style.height = `${this.lineHeight()}px`;
  }

  private visibleOffsets(): { from: number; to: number } {
    const range = this.viewportLines(6);
    return { from: this.doc.line(range.from).from, to: this.doc.line(range.to).to };
  }

  private revealHead() {
    const head = primaryRange(this.selection).head;
    const line = this.doc.lineAt(head).number;
    const lineHeight = this.lineHeight();
    const coords = this.coordsAt(head);
    const top = coords?.top ?? this.heights.offsetOf(line);
    const bottom = top + lineHeight;
    const height = this.scroller.clientHeight;
    const margin = Math.min(lineHeight * 3, Math.max(0, (height - lineHeight) / 2 - 1));
    let scrollTop = this.scroller.scrollTop;
    if (top - margin < scrollTop) scrollTop = Math.max(0, top - margin);
    else if (bottom + margin > scrollTop + height) scrollTop = bottom + margin - height;
    let scrollLeft = this.scroller.scrollLeft;
    if (coords && !this.options.wordWrap) {
      const gutter = this.codeLeftEdge();
      const padding = this.charWidth() * 2;
      const width = this.scroller.clientWidth;
      if (coords.left - padding < scrollLeft + gutter) scrollLeft = Math.max(0, coords.left - gutter - padding);
      else if (coords.left + padding > scrollLeft + width) scrollLeft = coords.left + padding - width;
    }
    if (scrollTop === this.scroller.scrollTop && scrollLeft === this.scroller.scrollLeft) return;
    this.scroller.scrollTop = scrollTop;
    this.scroller.scrollLeft = scrollLeft;
    this.paint();
  }

  private scrollToLine(line: number, where: "top" | "center" = "top") {
    this.space.style.height = `${this.contentHeight()}px`;
    const top = this.heights.offsetOf(line);
    const offset = where === "center" ? Math.max(0, top - (this.scroller.clientHeight - this.lineHeight()) / 2) : top;
    this.scroller.scrollTop = offset;
  }

  private report() {
    const head = primaryRange(this.selection).head;
    const line = this.doc.lineAt(head);
    const first = this.heights.lineAtY(this.scroller.scrollTop);
    this.handlers.onCursor(head, this.scroller.scrollTop, line.number, head - line.from + 1, first);
  }

  private font(): string {
    return `${this.options.fontSize}px ${this.options.fontFamily}`;
  }

  private charWidth(): number {
    return measureWidth("0", this.font());
  }

  private onFindKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      this.closeFind();
      return;
    }
    if (event.key === "Enter" && event.target === this.findInput) {
      event.preventDefault();
      if (event.altKey) this.selectMatches();
      else this.find(event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === "Enter" && event.target === this.replaceInput) {
      event.preventDefault();
      this.replace(event.ctrlKey || event.metaKey);
      return;
    }
    if (event.key === "F3") {
      event.preventDefault();
      this.find(event.shiftKey ? -1 : 1);
    }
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
    if (this.composing || event.isComposing || event.keyCode === 229) return;
    if (this.drag?.kind === "move" && event.key === "Escape") {
      event.preventDefault();
      this.endDrag();
      return;
    }
    if (this.completions.length > 0 && ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Escape", "Enter", "Tab"].includes(event.key) && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      if (event.key === "Escape") this.closeCompletions();
      else if (event.key === "ArrowDown" || event.key === "ArrowUp") this.moveCompletion(event.key === "ArrowDown" ? 1 : -1);
      else if (event.key === "PageDown" || event.key === "PageUp") this.moveCompletion(event.key === "PageDown" ? 8 : -8);
      else this.accept(this.completions[this.completionIndex]);
      return;
    }
    const chord = eventChord(event, true);
    if (chord) {
      const command = commandForChord(this.options.bindings, chord);
      const action = command ? COMMANDS[command] : undefined;
      if (command && action && editorCommands.has(command) && (!event.repeat || REPEATABLE.has(action))) {
        event.preventDefault();
        void this.perform(action);
        return;
      }
    }
    const key = event.key;
    const commandKey = event.ctrlKey || event.metaKey;
    const lower = key.toLowerCase();
    if (commandKey && !event.altKey && lower === "z") {
      event.preventDefault();
      this.undo(event.shiftKey);
      return;
    }
    if (commandKey && !event.altKey && lower === "y") {
      event.preventDefault();
      this.undo(true);
      return;
    }
    if (commandKey && !event.altKey && !event.shiftKey && lower === "a") {
      event.preventDefault();
      this.setSelection(selectAll(this.doc), { scroll: false });
      return;
    }
    if (commandKey && !event.altKey && !event.shiftKey && lower === "d") {
      event.preventDefault();
      this.selectNext();
      return;
    }
    if (key === "ArrowLeft" || key === "ArrowRight") {
      if (event.altKey && !event.shiftKey) return;
      event.preventDefault();
      const direction = key === "ArrowLeft" ? -1 : 1;
      const next = commandKey || event.altKey ? moveByWord(this.doc, this.selection, direction, event.shiftKey) : moveByCharacter(this.doc, this.selection, direction, event.shiftKey);
      this.setSelection(next);
      return;
    }
    if (key === "ArrowUp" || key === "ArrowDown") {
      if (event.altKey) return;
      event.preventDefault();
      const direction = key === "ArrowUp" ? -1 : 1;
      if (commandKey) this.scroller.scrollTop += direction * this.lineHeight();
      else this.moveVertically(direction, event.shiftKey, 1);
      return;
    }
    if (key === "Home" || key === "End") {
      event.preventDefault();
      const next = commandKey
        ? moveToDocumentEdge(this.doc, this.selection, key === "Home" ? "start" : "end", event.shiftKey)
        : key === "Home"
          ? smartHome(this.doc, this.selection, event.shiftKey)
          : moveToLineEdge(this.doc, this.selection, "end", event.shiftKey);
      this.setSelection(next);
      return;
    }
    if (key === "PageUp" || key === "PageDown") {
      event.preventDefault();
      const direction = key === "PageUp" ? -1 : 1;
      const lines = Math.max(1, Math.floor((this.scroller.clientHeight || this.lineHeight()) / this.lineHeight()) - 1);
      this.scroller.scrollTop += direction * lines * this.lineHeight();
      this.moveVertically(direction, event.shiftKey, lines);
      return;
    }
    if (key === "Backspace" || key === "Delete") {
      event.preventDefault();
      if (commandKey && event.shiftKey) this.deleteToLineEdge(key === "Backspace" ? -1 : 1);
      else this.deleteText(key === "Backspace" ? -1 : 1, commandKey || event.altKey);
      return;
    }
    if (key === "Enter") {
      event.preventDefault();
      this.insertEnter();
      return;
    }
    if (key === "Tab" && !commandKey && !event.altKey) {
      event.preventDefault();
      if (this.snippet) {
        this.moveSnippet(event.shiftKey ? -1 : 1);
        return;
      }
      if (!event.shiftKey && this.tryEmmet()) return;
      this.shiftIndent(event.shiftKey ? -1 : 1, false);
      return;
    }
    if (key === "Escape") {
      this.hover.hidden = true;
      if (this.snippet || !this.signature.hidden) {
        this.snippet = null;
        this.signature.hidden = true;
        return;
      }
      if (this.selection.ranges.length > 1) {
        event.preventDefault();
        this.setSelection(collapseToPrimary(this.selection));
        return;
      }
      const range = primaryRange(this.selection);
      if (range.anchor !== range.head && this.findBar.hidden) {
        event.preventDefault();
        this.setSelection(selectionOf(range.head));
        return;
      }
      if (!this.findBar.hidden) {
        event.preventDefault();
        this.closeFind();
      }
    }
  }

  private moveVertically(direction: -1 | 1, extend: boolean, count: number) {
    if (this.options.wordWrap && count === 1 && this.selection.ranges.length === 1) {
      const range = primaryRange(this.selection);
      const head = this.visualMove(range.head, direction);
      if (head !== null) {
        this.setSelection(selectionOf(extend ? range.anchor : head, head), { keepGoals: true });
        return;
      }
    }
    const moved = moveVertical(this.doc, this.selection, direction, extend, this.goals, this.options.tabSize, (line) => this.hidden(line), count);
    this.setSelection(moved.selection, { keepGoals: true });
    this.goals = moved.goals;
  }

  private visualMove(head: number, direction: -1 | 1): number | null {
    const line = this.doc.lineAt(head);
    const lineHeight = this.lineHeight();
    if (!this.rows.has(line.number)) return null;
    const coords = this.coordsAt(head);
    if (!coords) return null;
    const rowTop = this.heights.offsetOf(line.number);
    const count = Math.max(1, Math.round(this.heights.get(line.number) / lineHeight));
    const index = Math.round((coords.top - rowTop) / lineHeight);
    if ((direction < 0 && index <= 0) || (direction > 0 && index >= count - 1)) return null;
    const goal = this.goals?.[0] ?? coords.left;
    const targetTop = coords.top + direction * lineHeight;
    if (targetTop < this.scroller.scrollTop) this.scroller.scrollTop = targetTop;
    else if (targetTop + lineHeight > this.scroller.scrollTop + this.scroller.clientHeight) this.scroller.scrollTop = targetTop + lineHeight - this.scroller.clientHeight;
    const space = this.space.getBoundingClientRect();
    const offset = this.posAtCoords(space.left + goal, space.top + targetTop + lineHeight / 2).offset;
    this.goals = [goal];
    return offset;
  }

  private onBeforeInput(event: InputEvent) {
    if (this.composing || event.isComposing) return;
    const type = event.inputType;
    if (type === "insertText" || type === "insertReplacementText") {
      const data = event.data ?? event.dataTransfer?.getData("text/plain") ?? "";
      if (type === "insertReplacementText" && !event.data) return;
      event.preventDefault();
      if (data) this.insertText(data.replace(/\r\n?/g, "\n"));
      return;
    }
    if (type === "insertLineBreak" || type === "insertParagraph") {
      event.preventDefault();
      this.insertEnter();
      return;
    }
    if (type === "deleteContentBackward" || type === "deleteContentForward") {
      event.preventDefault();
      this.deleteText(type === "deleteContentBackward" ? -1 : 1, false);
      return;
    }
    if (type === "deleteWordBackward" || type === "deleteWordForward") {
      event.preventDefault();
      this.deleteText(type === "deleteWordBackward" ? -1 : 1, true);
      return;
    }
    if (type === "historyUndo" || type === "historyRedo") {
      event.preventDefault();
      this.undo(type === "historyRedo");
      return;
    }
    if (type === "insertFromPaste" || type === "insertFromDrop" || type === "deleteByCut") event.preventDefault();
  }

  private onInput() {
    if (this.composing || this.syncingInput) return;
    const value = this.input.value;
    if (!value) return;
    this.clearInput();
    this.insertText(value.replace(/\r\n?/g, "\n"));
  }

  private clearInput() {
    this.syncingInput = true;
    this.input.value = "";
    this.syncingInput = false;
  }

  private onCompositionStart() {
    this.composing = true;
    this.clearInput();
    this.root.classList.add("is-composing");
    this.input.classList.add("is-composing");
    this.placeInput();
  }

  private sizeComposition() {
    queueMicrotask(() => {
      const width = measureWidth(this.input.value, this.font());
      this.input.style.width = `${Math.ceil(width) + 4}px`;
    });
  }

  private onCompositionEnd(event: CompositionEvent) {
    this.composing = false;
    this.root.classList.remove("is-composing");
    this.input.classList.remove("is-composing");
    this.input.style.width = "";
    const text = event.data || this.input.value;
    this.clearInput();
    if (text) this.insertText(text.replace(/\r\n?/g, "\n"));
  }

  private onPaste(event: ClipboardEvent) {
    event.preventDefault();
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (text) this.pasteText(text);
  }

  private clipboardPayload(): Clip {
    const empty = this.selection.ranges.every((range) => range.anchor === range.head);
    if (empty) {
      const lines = [...new Set(this.selection.ranges.map((range) => this.doc.lineAt(range.head).number))].sort((left, right) => left - right);
      const pieces = lines.map((number) => `${this.doc.line(number).text}\n`);
      return { text: pieces.join(""), pieces, linewise: true };
    }
    const pieces = selectionPieces(this.doc, this.selection);
    return { text: pieces.join("\n"), pieces, linewise: false };
  }

  private onCopy(event: ClipboardEvent, cut: boolean) {
    event.preventDefault();
    const payload = this.clipboardPayload();
    this.clip = payload;
    event.clipboardData?.setData("text/plain", payload.text);
    if (cut) this.cutSelection(payload);
  }

  private async copy(cut: boolean) {
    const payload = this.clipboardPayload();
    this.clip = payload;
    if (navigator.clipboard) await navigator.clipboard.writeText(payload.text);
    if (cut) this.cutSelection(payload);
  }

  private cutSelection(payload: Clip) {
    if (this.options.readOnly) return;
    if (payload.linewise) this.runCommand(deleteLines(this.doc, this.selection));
    else this.insertText("");
  }

  private async paste() {
    const text = navigator.clipboard ? await navigator.clipboard.readText() : "";
    if (text) this.pasteText(text);
  }

  private pasteText(text: string) {
    if (this.options.readOnly) return;
    const normalized = text.replace(/\r\n?/g, "\n");
    const count = this.selection.ranges.length;
    const clip = this.clip && this.clip.text === normalized ? this.clip : null;
    const empty = this.selection.ranges.every((range) => range.anchor === range.head);
    if (clip?.linewise && empty) {
      const lines = [...new Set(this.selection.ranges.map((range) => this.doc.lineAt(range.head).number))].sort((left, right) => left - right);
      const pieces = clip.pieces.length === lines.length ? clip.pieces : lines.map(() => clip.text);
      const changes = lines.map((number, index) => {
        const from = this.doc.line(number).from;
        return { from, to: from, insert: pieces[index] ?? clip.text };
      });
      this.commit(changes, mapSelection(this.selection, changes));
      return;
    }
    if (count > 1) {
      const pieces = clip && clip.pieces.length === count ? clip.pieces : normalized.split("\n").length === count ? normalized.split("\n") : null;
      if (pieces) {
        this.insertPieces(pieces);
        return;
      }
    }
    if (normalized.includes("\n") && count === 1) {
      const range = primaryRange(this.selection);
      const line = this.doc.lineAt(rangeEdges(range).from);
      const before = line.text.slice(0, rangeEdges(range).from - line.from);
      if (/^[ \t]*$/.test(before)) {
        this.insertText(reindentPaste(normalized, before));
        return;
      }
    }
    this.insertText(normalized);
  }

  private insertPieces(pieces: string[]) {
    if (this.options.readOnly) return;
    const ordered = this.selection.ranges
      .map((range, index) => ({ edges: rangeEdges(range), index }))
      .sort((left, right) => left.edges.from - right.edges.from);
    const changes = ordered.map((item, position) => ({ from: item.edges.from, to: item.edges.to, insert: pieces[position] ?? "" }));
    let shift = 0;
    const ranges = changes.map((change) => {
      const head = change.from + shift + change.insert.length;
      shift += change.insert.length - (change.to - change.from);
      return { anchor: head, head };
    });
    this.commit(changes, normalizeSelection(ranges, this.selection.primary));
  }

  private insertEnter() {
    if (this.options.readOnly) return;
    this.snippet = null;
    const ranges = this.orderedRanges();
    this.history.begin(this.selection, "other");
    this.trackedHeads = [];
    let touch = this.doc.length;
    for (const { range } of ranges) {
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
      this.edit(edges.from, edges.to, insert);
      this.trackedHeads.push(edges.from + cursor);
    }
    this.finishTracked(ranges, touch, "\n");
  }

  private insertText(text: string) {
    if (this.options.readOnly) return;
    const ranges = this.orderedRanges();
    const single = text.length > 0 && [...text].length === 1;
    const kind: HistoryKind =
      single && text !== "\n" && !this.rectangular && ranges.every(({ range }) => range.anchor === range.head) ? (/\s/.test(text) ? "other" : "type") : "other";
    this.history.begin(this.selection, kind);
    this.trackedHeads = [];
    let touch = this.doc.length;
    for (const { range } of ranges) {
      const edges = rangeEdges(range);
      touch = Math.min(touch, edges.from);
      const pad = this.rectPad(edges, text);
      const closed = single ? this.typedExpansion(edges.from, edges.to, text) : null;
      const typed = closed?.insert ?? text;
      const insert = pad + typed;
      const head = (closed?.head ?? edges.from + text.length) + pad.length;
      this.edit(edges.from, edges.to, insert);
      const placed = single ? this.reindentAt(head) : head;
      this.trackedHeads.push(placed);
    }
    this.finishTracked(ranges, touch, text);
  }

  private orderedRanges(): { range: Range; index: number }[] {
    return this.selection.ranges
      .map((range, index) => ({ range, index }))
      .sort((left, right) => rangeEdges(right.range).from - rangeEdges(left.range).from);
  }

  private finishTracked(ranges: { range: Range; index: number }[], touch: number, inserted: string) {
    const heads = this.trackedHeads ?? [];
    this.trackedHeads = null;
    const primary = ranges.findIndex((item) => item.index === this.selection.primary);
    this.selection = clampSelection(this.doc, normalizeSelection(heads.map((head) => ({ anchor: head, head })), Math.max(0, primary)));
    this.history.end(this.selection);
    this.afterEdit(touch, inserted);
  }

  private typedExpansion(from: number, to: number, typed: string): { insert: string; head: number } | null {
    if (typed === ">" && from === to && this.behavior().htmlTags) {
      const closing = htmlClosingTag(this.doc.slice(this.doc.lineAt(from).from, from));
      if (closing) return { insert: `>${closing}`, head: from + 1 };
    }
    const start = Math.max(0, from - 1);
    const window = this.doc.slice(start, Math.min(this.doc.length, to + 1));
    const result = autoClose(window, from - start, to - start, typed, this.behavior().brackets);
    return result ? { insert: result.insert, head: result.head + start } : null;
  }

  private reindentAt(head: number): number {
    const behavior = this.behavior();
    if (!behavior.indent?.decrease && !behavior.htmlTags) return head;
    const line = this.doc.lineAt(Math.min(head, this.doc.length));
    const windowStart = this.doc.line(Math.max(1, line.number - 3000)).from;
    const text = this.doc.slice(windowStart, line.to);
    const updated = reindentLine(text, line.from - windowStart, line.text, head - line.from, this.options.tabSize, this.options.useTabs, behavior);
    if (!updated) return head;
    this.edit(line.from, line.to, updated.text);
    return line.from + updated.column;
  }

  private deleteText(direction: -1 | 1, byWord: boolean) {
    if (this.options.readOnly) return;
    const changes: Change[] = [];
    const pairs = new Set((this.behavior().brackets ?? [["(", ")"], ["[", "]"], ["{", "}"], ['"', '"'], ["'", "'"]]).map((item) => item.join("")));
    for (const range of this.selection.ranges) {
      const edges = rangeEdges(range);
      let from = edges.from;
      let to = edges.to;
      if (from === to) {
        const line = this.doc.lineAt(from);
        const local = from - line.from;
        if (direction < 0) {
          if (byWord) from = wordStep(this.doc, from, -1);
          else if (local === 0) from = Math.max(0, from - 1);
          else {
            const pair = `${line.text[local - 1] ?? ""}${line.text[local] ?? ""}`;
            const indent = indentDeleteStart(line.text, local, this.options.tabSize);
            if (pairs.has(pair) && pair.length === 2) {
              from -= 1;
              to += 1;
            } else if (indent !== null) from = line.from + indent;
            else from = line.from + stepBackward(line.text, local);
          }
        } else if (byWord) to = wordStep(this.doc, to, 1);
        else if (local >= line.text.length) to = Math.min(this.doc.length, to + 1);
        else to = line.from + stepForward(line.text, local);
      }
      if (from < to) changes.push({ from, to, insert: "" });
    }
    if (changes.length === 0) return;
    const merged = mergeChanges(changes);
    let shift = 0;
    const heads = merged.map((change) => {
      const head = change.from + shift;
      shift -= change.to - change.from;
      return head;
    });
    const collapsed = this.selection.ranges.every((range) => range.anchor === range.head);
    this.commit(merged, normalizeSelection(heads.map((head) => ({ anchor: head, head })), 0), collapsed && !byWord ? "delete" : "other");
  }

  private deleteToLineEdge(direction: -1 | 1) {
    if (this.options.readOnly) return;
    const changes = this.selection.ranges.map((range) => {
      const line = this.doc.lineAt(range.head);
      return direction < 0 ? { from: line.from, to: range.head, insert: "" } : { from: range.head, to: line.to, insert: "" };
    });
    const merged = mergeChanges(changes.filter((change) => change.from < change.to));
    if (merged.length === 0) return;
    this.commit(merged, mapSelection(collapseAll(this.selection), merged));
  }

  private runCommand(result: { changes: Change[]; selection: Selection }) {
    if (this.options.readOnly) return;
    this.commit(result.changes, result.selection);
  }

  private commit(changes: Change[], selection: Selection, kind: HistoryKind = "other") {
    if (this.options.readOnly) return;
    if (changes.length === 0) {
      this.setSelection(selection);
      return;
    }
    const merged = mergeChanges(changes);
    this.snippet = null;
    this.history.begin(this.selection, kind);
    for (let index = merged.length - 1; index >= 0; index -= 1) {
      const change = merged[index];
      if (change) this.edit(change.from, change.to, change.insert);
    }
    this.selection = clampSelection(this.doc, selection);
    this.history.end(this.selection);
    this.afterEdit(merged[0]?.from ?? 0, merged.map((change) => change.insert).join(""));
  }

  private edit(from: number, to: number, insert: string) {
    const removed = this.doc.slice(from, to);
    if (removed === insert) return;
    const line = this.doc.lineAt(from).number;
    const removedLines = newlineCount(removed);
    const insertedLines = newlineCount(insert);
    const foldCount = this.folds.length;
    this.adjustFolds(from, to, insert);
    this.history.apply(this.doc, from, to, insert);
    if (removedLines !== insertedLines) {
      this.heights.splice(line + 1, removedLines, insertedLines, this.lineHeight());
      for (const [number, row] of this.rows) {
        if (number < line) continue;
        row.el.remove();
        this.rows.delete(number);
      }
    }
    if (this.folds.length !== foldCount) this.applyFoldHeights();
    this.invalidate(line);
    if (this.trackedHeads) {
      const delta = insert.length - (to - from);
      this.trackedHeads = this.trackedHeads.map((head) => (head >= to ? head + delta : head > from ? Math.min(head, from + insert.length) : head));
    }
  }

  private afterEdit(offset: number, inserted: string) {
    this.folds = this.folds.filter((fold) => fold.end <= this.doc.lineCount && fold.start >= 1);
    this.providedFolds = this.providedFolds.filter((fold) => fold.end <= this.doc.lineCount && fold.start >= 1);
    this.goals = null;
    this.expandStack = [];
    this.closeCompletions();
    if (!this.colorApplying && !this.colorPicker.hidden) this.closeColor();
    this.paint();
    this.revealHead();
    this.handlers.onChange(this.doc.toString());
    this.report();
    this.scheduleLanguage();
    if (inserted.endsWith("(") || inserted.endsWith(",")) void this.loadSignature();
    else if (inserted.endsWith(")")) this.signature.hidden = true;
    if (!this.formatting && !this.snippet && (inserted.endsWith("}") || inserted.includes("\n"))) void this.formatTyped(offset);
  }

  private undo(redo: boolean) {
    if (this.options.readOnly) return;
    const lines = this.doc.lineCount;
    const result: HistoryResult | null = redo ? this.history.redo(this.doc) : this.history.undo(this.doc);
    if (!result) return;
    if (this.doc.lineCount !== lines) {
      this.folds = [];
      this.resetHeights();
      this.clearRows();
    }
    this.invalidate(this.doc.lineAt(Math.min(result.from, this.doc.length)).number);
    const fallback = redo ? (result.edits[result.edits.length - 1]?.from ?? 0) + (result.edits[result.edits.length - 1]?.inserted.length ?? 0) : result.edits[0]?.from ?? 0;
    this.selection = clampSelection(this.doc, result.selection ?? selectionOf(fallback));
    this.snippet = null;
    this.goals = null;
    this.closeCompletions();
    this.paint();
    this.revealHead();
    this.handlers.onChange(this.doc.toString());
    this.report();
    this.scheduleLanguage();
  }

  private setSelection(selection: Selection, options: SelectionOptions = {}) {
    const next = clampSelection(this.doc, selection);
    const changed = !sameSelection(next, this.selection);
    if (changed && options.recordCursor !== false) {
      this.cursorHistory.push(this.selection);
      if (this.cursorHistory.length > 100) this.cursorHistory.shift();
    }
    this.selection = next;
    if (changed) this.wordSelected = false;
    if (!options.keepGoals) this.goals = null;
    if (!options.keepStack) this.expandStack = [];
    if (!this.rectHold) this.rectangular = false;
    if (!this.snippetNav) this.snippet = null;
    if (changed) this.closeCompletions();
    this.paint();
    if (options.scroll !== false) this.revealHead();
    this.report();
  }

  private cursorUndo() {
    const previous = this.cursorHistory.pop();
    if (!previous) return;
    this.setSelection(previous, { recordCursor: false });
  }

  private expandSelection() {
    const next = expandSelection(this.doc, this.selection);
    if (sameSelection(next, this.selection)) return;
    const stack = [...this.expandStack, this.selection];
    this.setSelection(next, { keepStack: true });
    this.expandStack = stack;
  }

  private shrinkSelection() {
    const previous = this.expandStack.pop();
    if (!previous) return;
    const stack = this.expandStack;
    this.setSelection(previous, { keepStack: true });
    this.expandStack = stack;
  }

  private jumpToBracket() {
    const head = primaryRange(this.selection).head;
    const bracket = this.findMatchingBracket(head);
    if (!bracket) return;
    const target = bracket.from === head || bracket.from === head - 1 ? bracket.to : bracket.from;
    this.setSelection(selectionOf(target));
  }

  private selectLines() {
    const ranges = this.selection.ranges.map((range) => {
      const edges = rangeEdges(range);
      const start = lineRangeAt(this.doc, edges.from);
      const end = lineRangeAt(this.doc, edges.to);
      const extend = edges.from === start.from && edges.to === end.from && edges.to > edges.from;
      const to = extend ? lineRangeAt(this.doc, edges.to).to : end.to;
      return { anchor: start.from, head: to };
    });
    this.setSelection(normalizeSelection(ranges, this.selection.primary));
  }

  private clickCount(event: PointerEvent): number {
    const now = event.timeStamp || performance.now();
    const near = Math.abs(event.clientX - this.clicks.x) < 5 && Math.abs(event.clientY - this.clicks.y) < 5;
    const count = near && now - this.clicks.time < 450 ? (this.clicks.count % 3) + 1 : 1;
    this.clicks = { count, time: now, x: event.clientX, y: event.clientY };
    return count;
  }

  private onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || event.pointerType === "touch") return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target === this.scroller && event.clientX > this.scroller.getBoundingClientRect().left + this.scroller.clientWidth) return;
    if (target === this.scroller && event.clientY > this.scroller.getBoundingClientRect().top + this.scroller.clientHeight) return;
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
    if (fold instanceof HTMLElement && !fold.classList.contains("is-empty")) {
      event.preventDefault();
      this.toggleFold(Number(fold.dataset.fold));
      return;
    }
    const unfold = target.closest("[data-unfold]");
    if (unfold instanceof HTMLElement) {
      event.preventDefault();
      this.unfoldAt(Number(unfold.dataset.unfold));
      return;
    }
    event.preventDefault();
    this.focus();
    window.clearTimeout(this.hoverTimer);
    this.hover.hidden = true;
    const count = this.clickCount(event);
    const point = this.posAtCoords(event.clientX, event.clientY);
    this.scroller.setPointerCapture(event.pointerId);
    this.dragPointer = { x: event.clientX, y: event.clientY };
    const inGutter = target.closest(".qe-gutter") !== null;
    if (inGutter) {
      const lineRange = lineRangeAt(this.doc, point.offset);
      const origin = event.shiftKey ? this.anchorUnit("line") : lineRange;
      this.drag = { kind: "gutter", origin };
      this.setSelection(selectionOf(...rangeTuple(extendByUnit(this.doc, origin, point.offset, "line"))), { scroll: false });
      return;
    }
    if (event.altKey && event.shiftKey) {
      this.rectangular = true;
      this.rectHold = true;
      this.rectAnchorColumn = point.column;
      this.rectHeadColumn = point.column;
      this.drag = { kind: "rect", line: point.line, column: point.column };
      this.setSelection(rectangularSelection(this.doc, point.line, point.column, point.line, point.column, this.options.tabSize), { scroll: false });
      return;
    }
    const unit: SelectionUnit = count === 3 ? "line" : count === 2 ? "word" : "char";
    if (event.altKey) {
      const origin = unitRangeAt(this.doc, point.offset, unit);
      const base = this.selection.ranges.map((range) => ({ ...range }));
      this.drag = { kind: "select", unit, origin, add: true, base, primary: this.selection.primary };
      this.setSelection(addRange(this.selection, { anchor: origin.from, head: origin.to }), { scroll: false });
      return;
    }
    if (event.shiftKey) {
      const origin = this.anchorUnit(unit);
      this.drag = { kind: "select", unit, origin, add: false, base: [], primary: 0 };
      this.setSelection(selectionOf(...rangeTuple(extendByUnit(this.doc, origin, point.offset, unit))), { scroll: false });
      return;
    }
    if (count === 1 && !this.options.readOnly) {
      const inside = this.selection.ranges.find((range) => {
        const edges = rangeEdges(range);
        return edges.from < edges.to && point.offset > edges.from && point.offset < edges.to;
      });
      if (inside) {
        this.drag = { kind: "pending-move", offset: point.offset, x: event.clientX, y: event.clientY };
        return;
      }
    }
    const origin = unitRangeAt(this.doc, point.offset, unit);
    this.drag = { kind: "select", unit, origin, add: false, base: [], primary: 0 };
    this.goals = null;
    this.setSelection(selectionOf(origin.from, origin.to), { scroll: false });
  }

  private anchorUnit(unit: SelectionUnit): { from: number; to: number } {
    const anchor = primaryRange(this.selection).anchor;
    if (unit === "char") return { from: anchor, to: anchor };
    const range = unitRangeAt(this.doc, anchor, unit);
    return range;
  }

  private onPointerMove(event: PointerEvent) {
    if (!this.drag) {
      if (event.buttons === 0) this.scheduleHover(event);
      return;
    }
    this.dragPointer = { x: event.clientX, y: event.clientY };
    this.autoScroll.update(event.clientX, event.clientY);
    this.dragTo(event.clientX, event.clientY);
  }

  private dragTo(x: number, y: number) {
    const drag = this.drag;
    if (!drag) return;
    if (drag.kind === "pending-move") {
      if (Math.abs(x - drag.x) < 4 && Math.abs(y - drag.y) < 4) return;
      const range = this.selection.ranges.find((item) => {
        const edges = rangeEdges(item);
        return drag.offset > edges.from && drag.offset < edges.to;
      });
      if (!range) {
        this.drag = null;
        return;
      }
      const edges = rangeEdges(range);
      this.drag = { kind: "move", text: this.doc.slice(edges.from, edges.to), from: edges.from, to: edges.to, drop: null };
      this.root.classList.add("is-dragging-text");
      this.dragTo(x, y);
      return;
    }
    const point = this.posAtCoords(x, y);
    if (drag.kind === "move") {
      drag.drop = point.offset > drag.from && point.offset < drag.to ? null : point.offset;
      this.showDropCaret(drag.drop);
      return;
    }
    if (drag.kind === "rect") {
      this.rectHeadColumn = point.column;
      this.setSelection(rectangularSelection(this.doc, drag.line, drag.column, point.line, point.column, this.options.tabSize), { scroll: false });
      return;
    }
    if (drag.kind === "gutter") {
      this.setSelection(selectionOf(...rangeTuple(extendByUnit(this.doc, drag.origin, point.offset, "line"))), { scroll: false });
      return;
    }
    const range = extendByUnit(this.doc, drag.origin, point.offset, drag.unit);
    if (drag.add) this.setSelection(normalizeSelection([...drag.base, range], drag.base.length), { scroll: false });
    else this.setSelection(selectionOf(range.anchor, range.head), { scroll: false });
  }

  private onPointerUp(event: PointerEvent) {
    const drag = this.drag;
    if (!drag) return;
    if (this.scroller.hasPointerCapture(event.pointerId)) this.scroller.releasePointerCapture(event.pointerId);
    if (drag.kind === "pending-move") {
      this.drag = null;
      this.setSelection(selectionOf(drag.offset));
    } else if (drag.kind === "move") {
      const copy = event.ctrlKey || event.metaKey;
      this.endDrag();
      if (drag.drop !== null) this.moveText(drag, drag.drop, copy);
      return;
    }
    this.endDrag();
  }

  private endDrag() {
    this.autoScroll.stop();
    this.drag = null;
    this.dragPointer = null;
    this.rectHold = false;
    this.root.classList.remove("is-dragging-text");
    this.hideDropCaret();
  }

  private moveText(drag: { text: string; from: number; to: number }, drop: number, copy: boolean) {
    if (this.options.readOnly) return;
    const changes: Change[] = [{ from: drop, to: drop, insert: drag.text }];
    if (!copy) changes.push({ from: drag.from, to: drag.to, insert: "" });
    const removedBefore = !copy && drag.to <= drop ? drag.to - drag.from : 0;
    const start = drop - removedBefore;
    this.commit(changes, selectionOf(start, start + drag.text.length));
  }

  private showDropCaret(offset: number | null) {
    if (offset === null) {
      this.hideDropCaret();
      return;
    }
    const coords = this.coordsAt(offset);
    if (!coords) return;
    this.dropCaret ??= element("div", "qe-caret qe-drop-caret");
    this.dropCaret.style.left = `${coords.left}px`;
    this.dropCaret.style.top = `${coords.top}px`;
    this.dropCaret.style.height = `${this.lineHeight()}px`;
    if (!this.dropCaret.isConnected) this.caretLayer.append(this.dropCaret);
  }

  private hideDropCaret() {
    this.dropCaret?.remove();
  }

  private onExternalDragOver(event: DragEvent) {
    if (this.options.readOnly || !event.dataTransfer?.types.includes("text/plain")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    this.showDropCaret(this.posAtCoords(event.clientX, event.clientY).offset);
  }

  private onExternalDrop(event: DragEvent) {
    this.hideDropCaret();
    if (this.options.readOnly) return;
    const text = event.dataTransfer?.getData("text/plain");
    if (!text) return;
    event.preventDefault();
    const at = this.posAtCoords(event.clientX, event.clientY).offset;
    const normalized = text.replace(/\r\n?/g, "\n");
    this.focus();
    this.commit([{ from: at, to: at, insert: normalized }], selectionOf(at, at + normalized.length));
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
    this.gotoRow.hidden = true;
    this.replaceRow.hidden = this.options.readOnly || !replace;
    const range = primaryRange(this.selection);
    const edges = rangeEdges(range);
    const selected = edges.from === edges.to ? wordAt(this.doc.slice(this.doc.lineAt(range.head).from, this.doc.lineAt(range.head).to), range.head - this.doc.lineAt(range.head).from, this.behavior().wordPattern).text : this.doc.slice(edges.from, edges.to);
    if (selected && !selected.includes("\n") && selected.length < 500) this.findInput.value = selected;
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
    this.gotoInput.value = String(this.doc.lineAt(primaryRange(this.selection).head).number);
    this.gotoInput.focus();
    this.gotoInput.select();
  }

  private goToInput() {
    const [lineText, columnText] = this.gotoInput.value.split(/[:,]/);
    const line = Number(lineText);
    if (!Number.isFinite(line) || line < 1) return;
    const info = this.doc.line(Math.floor(line));
    const column = Number(columnText);
    this.findBar.hidden = true;
    this.gotoRow.hidden = true;
    this.revealLine(info.number);
    if (Number.isFinite(column) && column > 1) {
      this.setSelection(selectionOf(Math.min(info.to, info.from + Math.floor(column) - 1)));
    }
  }

  private find(direction: 1 | -1) {
    if (!this.query.search) {
      this.openFind(false);
      return;
    }
    const text = this.doc.toString();
    const range = primaryRange(this.selection);
    const edges = rangeEdges(range);
    const start = direction > 0 ? edges.to : edges.from;
    const match = direction > 0 ? nextMatch(text, this.query, start, true) : previousMatch(text, this.query, start, true);
    if (!match) return;
    this.unfoldAt(this.doc.lineAt(match.from).number);
    this.setSelection(selectionOf(match.from, match.to));
  }

  private replace(all: boolean) {
    if (this.options.readOnly) return;
    const text = this.doc.toString();
    if (all) {
      const result = replaceAll(text, this.query, this.query.replace ?? "");
      if (result.count === 0) return;
      const change = commonEdit(text, result.text);
      this.commit([change], selectionOf(change.from));
      return;
    }
    const result = replaceOne(text, this.query, this.query.replace ?? "", rangeEdges(primaryRange(this.selection)).from);
    if (!result) return;
    const change = commonEdit(text, result.text);
    this.commit([change], selectionOf(result.cursor));
    this.find(1);
  }

  private selectMatches() {
    const matches = this.searchResults().length > 0 ? this.searchResults() : searchMatches(this.doc.toString(), this.query);
    if (matches.length === 0) return;
    const head = primaryRange(this.selection).head;
    const primary = Math.max(0, matches.findIndex((match) => match.to >= head));
    this.setSelection({ ranges: matches.map((match) => ({ anchor: match.from, head: match.to })), primary }, { scroll: false });
    this.focus();
  }

  private occurrenceNeedle(): string | null {
    const edges = rangeEdges(primaryRange(this.selection));
    return edges.from === edges.to ? null : this.doc.slice(edges.from, edges.to);
  }

  private selectNext() {
    const range = primaryRange(this.selection);
    const edges = rangeEdges(range);
    if (edges.from === edges.to) {
      const word = wordRangeAt(this.doc, range.head);
      if (word.from === word.to || !/[\p{L}\p{N}_$]/u.test(this.doc.slice(word.from, word.to))) return;
      const ranges = this.selection.ranges.map((item) => (item === range ? { anchor: word.from, head: word.to } : item));
      this.setSelection(normalizeSelection(ranges, this.selection.primary));
      this.wordSelected = true;
      return;
    }
    const needle = this.occurrenceNeedle();
    if (!needle) return;
    const wordSelected = this.wordSelected;
    const text = this.doc.toString();
    const taken = new Set(this.selection.ranges.map((item) => rangeEdges(item).from));
    const whole = wordSelected;
    const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}_$]/u.test(char);
    const accept = (index: number) => !taken.has(index) && (!whole || (!isWord(text[index - 1]) && !isWord(text[index + needle.length])));
    let at = -1;
    for (let index = text.indexOf(needle, edges.to); index >= 0; index = text.indexOf(needle, index + 1)) {
      if (accept(index)) {
        at = index;
        break;
      }
    }
    if (at < 0) {
      for (let index = text.indexOf(needle); index >= 0 && index < edges.from; index = text.indexOf(needle, index + 1)) {
        if (accept(index)) {
          at = index;
          break;
        }
      }
    }
    if (at < 0) return;
    this.setSelection(addRange(this.selection, { anchor: at, head: at + needle.length }));
    this.wordSelected = wordSelected;
  }

  private selectAllOccurrences() {
    if (!this.findBar.hidden && this.query.search) {
      this.selectMatches();
      return;
    }
    const range = primaryRange(this.selection);
    let edges = rangeEdges(range);
    let whole = false;
    if (edges.from === edges.to) {
      edges = wordRangeAt(this.doc, range.head);
      whole = true;
      if (edges.from === edges.to) return;
    }
    const needle = this.doc.slice(edges.from, edges.to);
    const text = this.doc.toString();
    const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}_$]/u.test(char);
    const ranges: Range[] = [];
    let primary = 0;
    for (let index = text.indexOf(needle); index >= 0 && ranges.length < 10_000; index = text.indexOf(needle, index + Math.max(1, needle.length))) {
      if (whole && (isWord(text[index - 1]) || isWord(text[index + needle.length]))) continue;
      if (index === edges.from) primary = ranges.length;
      ranges.push({ anchor: index, head: index + needle.length });
    }
    if (ranges.length === 0) return;
    this.setSelection({ ranges, primary }, { scroll: false });
  }

  private applyLineEdits(edits: { from: number; to: number; insert: string }[]) {
    if (this.options.readOnly || edits.length === 0) return;
    const fine = edits.flatMap((edit) => splitLineEdit(this.doc.slice(edit.from, edit.to), edit));
    this.commit(fine, mapSelection(this.selection, fine));
  }

  private moveLines(direction: -1 | 1) {
    if (this.options.readOnly) return;
    const blocks = selectedLines(this.doc, this.selection);
    if (direction < 0 && blocks.some((block) => block.start === 1)) return;
    if (direction > 0 && blocks.some((block) => block.end === this.doc.lineCount)) return;
    const changes: Change[] = [];
    const shifts: { start: number; end: number; delta: number }[] = [];
    for (const block of blocks) {
      const first = this.doc.line(block.start);
      const last = this.doc.line(block.end);
      const blockText = this.doc.slice(first.from, last.to);
      if (direction < 0) {
        const previous = this.doc.line(block.start - 1);
        changes.push({ from: previous.from, to: last.to, insert: `${blockText}\n${previous.text}` });
        shifts.push({ start: first.from, end: last.to, delta: -(previous.text.length + 1) });
      } else {
        const next = this.doc.line(block.end + 1);
        changes.push({ from: first.from, to: next.to, insert: `${next.text}\n${blockText}` });
        shifts.push({ start: first.from, end: last.to, delta: next.text.length + 1 });
      }
    }
    const move = (offset: number) => {
      const shift = shifts.find((item) => offset >= item.start && offset <= item.end + 1);
      return shift ? offset + shift.delta : offset;
    };
    const ranges = this.selection.ranges.map((range) => ({ anchor: move(range.anchor), head: move(range.head) }));
    const folds = this.folds;
    this.commit(changes, normalizeSelection(ranges, this.selection.primary));
    if (folds.length !== this.folds.length) this.applyFoldHeights();
  }

  private shiftIndent(direction: 1 | -1, lines: boolean) {
    if (this.options.readOnly) return;
    const unit = indentUnit(this.options.tabSize, this.options.useTabs);
    const empty = this.selection.ranges.every((range) => range.anchor === range.head);
    const singleLine = this.selection.ranges.every((range) => this.doc.lineAt(range.anchor).number === this.doc.lineAt(range.head).number);
    if (!lines && direction > 0 && (empty || (singleLine && !this.selection.ranges.some((range) => this.coversLine(range))))) {
      if (empty && this.options.useTabs) {
        this.insertText("\t");
        return;
      }
      const changes = this.selection.ranges.map((range) => {
        const edges = rangeEdges(range);
        const line = this.doc.lineAt(edges.from);
        const column = columnOf(line.text, edges.from - line.from, this.options.tabSize);
        const size = this.options.useTabs ? 0 : this.options.tabSize - (column % this.options.tabSize);
        return { from: edges.from, to: edges.to, insert: this.options.useTabs ? "\t" : " ".repeat(size || this.options.tabSize) };
      });
      this.commit(changes, mapSelection(collapseAll(this.selection), changes));
      return;
    }
    const blocks = selectedLines(this.doc, this.selection);
    const changes: Change[] = [];
    for (const block of blocks) {
      for (let number = block.start; number <= block.end; number += 1) {
        const line = this.doc.line(number);
        if (direction > 0) {
          if (line.text.trim() || block.start === block.end) changes.push({ from: line.from, to: line.from, insert: unit });
          continue;
        }
        const next = outdent(line.text, unit, this.options.tabSize);
        const removed = line.text.length - next.length;
        if (removed > 0) changes.push({ from: line.from, to: line.from + removed, insert: "" });
      }
    }
    if (changes.length === 0) return;
    const mapped = this.selection.ranges.map((range) => {
      const map = (offset: number, isStart: boolean) => {
        const line = this.doc.lineAt(offset);
        const atStart = offset === line.from && isStart && range.anchor !== range.head;
        let shift = 0;
        for (const change of changes) {
          if (change.from > offset) break;
          if (change.from === offset && change.to === offset && atStart) continue;
          shift += change.insert.length - (Math.min(change.to, offset) - change.from);
        }
        return offset + shift;
      };
      const edges = rangeEdges(range);
      const from = map(edges.from, true);
      const to = map(edges.to, false);
      return range.anchor <= range.head ? { anchor: from, head: to } : { anchor: to, head: from };
    });
    this.commit(changes, normalizeSelection(mapped, this.selection.primary));
  }

  private coversLine(range: Range): boolean {
    const edges = rangeEdges(range);
    const line = this.doc.lineAt(edges.from);
    return edges.from === line.from && edges.to >= line.to && edges.to > edges.from;
  }

  private tryEmmet(): boolean {
    const language = this.options.languageId;
    if (language !== "html" && language !== "css") return false;
    if (this.selection.ranges.length !== 1) return false;
    const head = primaryRange(this.selection).head;
    if (rangeEdges(primaryRange(this.selection)).from !== head || rangeEdges(primaryRange(this.selection)).to !== head) return false;
    const line = this.doc.lineAt(head);
    const before = this.doc.slice(line.from, head);
    const match = /[^\s]+$/.exec(before);
    if (!match) return false;
    const expanded = expandEmmet(match[0], language);
    if (!expanded) return false;
    const from = head - match[0].length;
    this.commit([{ from, to: head, insert: expanded }], selectionOf(from + expanded.length));
    return true;
  }

  private toggleFold(line: number) {
    const existing = this.folds.findIndex((fold) => fold.start === line);
    if (existing >= 0) this.folds.splice(existing, 1);
    else {
      const range = this.foldRange(line, this.lineTexts());
      if (range) this.folds.push(range);
    }
    this.afterFoldChange();
  }

  private foldAt(line: number) {
    if (this.folds.some((fold) => fold.start === line)) return;
    let target = line;
    while (target >= 1) {
      const range = this.foldRange(target, this.lineTexts());
      if (range && range.end >= line) {
        if (!this.folds.some((fold) => fold.start === target)) this.folds.push(range);
        this.afterFoldChange();
        return;
      }
      target -= 1;
      if (line - target > 2000) return;
    }
  }

  private unfoldAt(line: number) {
    const before = this.folds.length;
    this.folds = this.folds.filter((fold) => !(line >= fold.start && line <= fold.end));
    if (this.folds.length !== before) this.afterFoldChange();
  }

  private foldAll() {
    const lines = this.lineTexts();
    const folds: Fold[] = [];
    for (let number = 1; number <= lines.length; number += 1) {
      const range = this.foldRange(number, lines);
      if (range) folds.push(range);
    }
    this.folds = folds;
    this.afterFoldChange();
  }

  private afterFoldChange() {
    this.applyFoldHeights();
    const ranges = this.selection.ranges.map((range) => {
      const line = this.doc.lineAt(range.head).number;
      const fold = this.folds.find((item) => line > item.start && line <= item.end);
      if (!fold) return range;
      const at = this.doc.line(fold.start).to;
      return { anchor: at, head: at };
    });
    this.selection = normalizeSelection(ranges, this.selection.primary);
    this.minimapKey = "";
    this.paint();
    this.report();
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
      this.history.begin(this.selection, "other");
      this.snippet = null;
      this.edit(word.from, head, expanded.text);
      this.snippet = expanded.stops.length > 1 ? { stops: expanded.stops.map((stop) => word.from + stop), index: 0 } : null;
      this.selection = selectionOf(word.from + expanded.cursor);
      this.history.end(this.selection);
      this.closeCompletions();
      this.afterEdit(word.from, expanded.text);
      return;
    }
    const edit = acceptCompletion(text, head, item);
    this.commit([edit], selectionOf(edit.from + edit.insert.length));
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
    if (this.drag) return;
    const point = this.posAtCoords(event.clientX, event.clientY);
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
    const changes = edits.map((edit) => ({ from: edit.from, to: edit.to, insert: edit.insert }));
    this.commit(changes, mapSelection(this.selection, changes));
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

  private colorSwatch(color: ParsedColor): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.tabIndex = -1;
    button.className = "qe-swatch";
    button.dataset.colorStart = String(color.from);
    button.dataset.colorEnd = String(color.to);
    button.style.setProperty("--swatch", rgbaCss(color.rgba));
    button.title = "Choose color";
    button.setAttribute("aria-label", "Choose color");
    return button;
  }

  private openColor(swatch: HTMLElement) {
    const row = swatch.closest<HTMLElement>(".qe-row");
    if (!row) return;
    const lineFrom = this.doc.line(Number(row.dataset.line)).from;
    const from = lineFrom + Number(swatch.dataset.colorStart);
    const to = lineFrom + Number(swatch.dataset.colorEnd);
    const text = this.doc.slice(from, to);
    const parsed = parseColor(text);
    if (!parsed || parsed.end !== text.length || this.options.readOnly) return;
    if (this.colorSession) {
      this.history.end(this.selection);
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
      this.history.end(this.selection);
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
      this.history.begin(this.selection, "other");
      this.colorSession = true;
    }
    this.edit(from, to, text);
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
    const line = this.doc.lineAt(this.colorFrom);
    const swatch = this.rows.get(line.number)?.el.querySelector(`[data-color-start="${this.colorFrom - line.from}"]`);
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

  private canFold(line: number): boolean {
    if (this.providedFolds.some((fold) => fold.start === line)) return true;
    const text = this.doc.line(line).text;
    const markers = this.behavior().folding?.markers;
    if (markers) {
      markers.start.lastIndex = 0;
      if (markers.start.test(text)) return true;
    }
    if (this.behavior().folding?.offSide === false || !text.trim()) return false;
    const indent = leadingWidth(text, this.options.tabSize);
    for (let number = line + 1; number <= this.doc.lineCount && number <= line + 500; number += 1) {
      const next = this.doc.line(number).text;
      if (!next.trim()) continue;
      return leadingWidth(next, this.options.tabSize) > indent;
    }
    return false;
  }

  private foldRange(line: number, lines: string[]): FoldRange | null {
    const provided = this.providedFolds.find((fold) => fold.start === line);
    if (provided) return provided;
    if (!(lines[line - 1] ?? "").trim()) return null;
    const markers = this.behavior().folding?.markers;
    if (markers) {
      const marked = markerFold(lines, line, markers.start, markers.end);
      if (marked) return marked;
    }
    if (this.behavior().folding?.offSide === false) return null;
    return foldableLines(lines, line);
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
      const change = commonEdit(current.text, formatted);
      const absolute = { from: current.from + change.from, to: current.from + change.to, insert: change.insert };
      this.history.end();
      this.history.begin(this.selection, "other");
      this.edit(absolute.from, absolute.to, absolute.insert);
      this.selection = mapSelection(this.selection, [absolute]);
      this.history.end(this.selection);
      this.paint();
      this.handlers.onChange(this.doc.toString());
      this.report();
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
  keyword: "#b79bff",
  string: "#9fd49a",
  number: "#f2a97a",
  comment: "#646882",
  function: "#86b3ff",
  type: "#f0cb84",
  operator: "#7fd3df",
  attribute: "#f28f99",
  variable: "#c3c6d4",
  punctuation: "#8c90a5",
  atom: "#f2a97a",
  caret: "#9a8cff",
};

const LIGHT_TOKENS: Record<string, string> = {
  keyword: "#7f3fd0",
  string: "#2c8040",
  number: "#b4550f",
  comment: "#9294a5",
  function: "#2d5fd3",
  type: "#9a630b",
  operator: "#0c7a89",
  attribute: "#c23a52",
  variable: "#2b2d38",
  punctuation: "#6e7182",
  atom: "#b4550f",
  caret: "#5a4fe0",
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


function mergeChanges(changes: Change[]): Change[] {
  const sorted = [...changes].sort((left, right) => left.from - right.from || left.to - right.to);
  const merged: Change[] = [];
  for (const change of sorted) {
    const last = merged[merged.length - 1];
    if (last && change.from < last.to) {
      last.to = Math.max(last.to, change.to);
      last.insert += change.insert;
      continue;
    }
    if (last && change.from === last.to && change.from === change.to && last.from === last.to) {
      last.insert += change.insert;
      continue;
    }
    merged.push({ ...change });
  }
  return merged;
}

function collapseAll(selection: Selection): Selection {
  return { ranges: selection.ranges.map((range) => ({ anchor: range.head, head: range.head })), primary: selection.primary };
}

function rangeTuple(range: Range): [number, number] {
  return [range.anchor, range.head];
}

function splitLineEdit(removed: string, edit: Change): Change[] {
  const before = removed.split("\n");
  const after = edit.insert.split("\n");
  if (before.length !== after.length) return [edit];
  const changes: Change[] = [];
  let offset = edit.from;
  before.forEach((line, index) => {
    const next = after[index] ?? "";
    if (line !== next) {
      const diff = commonEdit(line, next);
      changes.push({ from: offset + diff.from, to: offset + diff.to, insert: diff.insert });
    }
    offset += line.length + 1;
  });
  return changes;
}

function bracketDepths(
  text: string,
  spans: TokenSpan[],
  start: number,
  brackets: { opens: Set<string>; closes: Set<string> },
): { depths: Map<number, number>; end: number } {
  const depths = new Map<number, number>();
  let depth = start;
  const ignored = new Uint8Array(text.length);
  for (const span of spans) {
    if (span.type === "string" || span.type === "comment") ignored.fill(1, span.from, span.to);
  }
  for (let index = 0; index < text.length; index += 1) {
    if (ignored[index]) continue;
    const char = text[index] ?? "";
    if (brackets.opens.has(char)) {
      depths.set(index, depth % 4);
      depth += 1;
    } else if (brackets.closes.has(char) && depth > 0) {
      depth -= 1;
      depths.set(index, depth % 4);
    }
  }
  return { depths, end: depth };
}

function stateKey(state: TokenState): string {
  try {
    return JSON.stringify(state);
  } catch {
    return String(Math.random());
  }
}

function matchesIn(matches: { from: number; to: number }[], from: number, to: number): { from: number; to: number }[] {
  if (matches.length === 0) return [];
  let low = 0;
  let high = matches.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((matches[mid]?.to ?? 0) < from) low = mid + 1;
    else high = mid;
  }
  const found: { from: number; to: number }[] = [];
  for (let index = low; index < matches.length; index += 1) {
    const match = matches[index];
    if (!match || match.from > to) break;
    found.push(match);
  }
  return found;
}

function leadingWidth(text: string, tabSize: number): number {
  let width = 0;
  for (const char of text) {
    if (char === " ") width += 1;
    else if (char === "\t") width += tabSize - (width % tabSize);
    else break;
  }
  return width;
}
