import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  search,
  SearchQuery,
  selectMatches,
  setSearchQuery,
} from "@codemirror/search";
import type { EditorView, Panel, ViewUpdate } from "@codemirror/view";

export function quarkSearch() {
  return search({
    top: true,
    createPanel(view) {
      return new FindPanel(view);
    },
  });
}

class FindPanel implements Panel {
  readonly dom: HTMLElement;
  readonly top = true;
  readonly pos = 80;
  private query: SearchQuery;
  private readonly view: EditorView;
  private readonly findInput: HTMLInputElement;
  private readonly replaceInput: HTMLInputElement;
  private readonly replaceRow: HTMLElement;
  private readonly caseButton: HTMLButtonElement;
  private readonly regexpButton: HTMLButtonElement;
  private readonly wordButton: HTMLButtonElement;

  constructor(view: EditorView) {
    this.view = view;
    this.query = getSearchQuery(view.state);
    this.findInput = input("Find", true);
    this.replaceInput = input("Replace", false);
    this.caseButton = toggle("case", "Match case", this.query.caseSensitive);
    this.regexpButton = toggle("regex", "Use a regular expression", this.query.regexp);
    this.wordButton = toggle("word", "Match whole words", this.query.wholeWord);
    this.findInput.value = this.query.search;
    this.replaceInput.value = this.query.replace;
    this.findInput.addEventListener("input", () => this.commit());
    this.replaceInput.addEventListener("input", () => this.commit());
    for (const button of [this.caseButton, this.regexpButton, this.wordButton]) {
      button.addEventListener("click", () => {
        button.setAttribute("aria-pressed", button.getAttribute("aria-pressed") === "true" ? "false" : "true");
        this.commit();
      });
    }

    const findRow = row();
    findRow.append(
      this.findInput,
      this.caseButton,
      this.regexpButton,
      this.wordButton,
      action("down", "Find next", () => findNext(view)),
      action("up", "Find previous", () => findPrevious(view)),
      action("x", "Close", () => closeSearchPanel(view), "quark-find-close"),
    );
    this.replaceRow = row();
    this.replaceRow.append(
      this.replaceInput,
      action("replace", "Replace the current match", () => replaceNext(view)),
      action("replaceAll", "Replace every match", () => replaceAll(view)),
      action("select", "Select every match", () => selectMatches(view)),
    );
    this.replaceRow.hidden = view.state.readOnly;
    this.dom = document.createElement("div");
    this.dom.className = "quark-find";
    this.dom.append(findRow, this.replaceRow);
    this.dom.addEventListener("keydown", (event) => this.onKey(event));
    this.markValidity();
  }

  mount() {
    this.findInput.select();
  }

  update(update: ViewUpdate) {
    for (const transaction of update.transactions) {
      for (const effect of transaction.effects) {
        if (effect.is(setSearchQuery) && !effect.value.eq(this.query)) this.show(effect.value);
      }
    }
    this.replaceRow.hidden = update.state.readOnly;
  }

  private onKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeSearchPanel(this.view);
      return;
    }
    if (event.key === "Enter" && event.target === this.findInput) {
      event.preventDefault();
      (event.shiftKey ? findPrevious : findNext)(this.view);
      return;
    }
    if (event.key === "Enter" && event.target === this.replaceInput) {
      event.preventDefault();
      replaceNext(this.view);
      return;
    }
    if (event.key === "F3") {
      event.preventDefault();
      (event.shiftKey ? findPrevious : findNext)(this.view);
    }
  }

  private commit() {
    const query = new SearchQuery({
      search: this.findInput.value,
      replace: this.replaceInput.value,
      caseSensitive: pressed(this.caseButton),
      regexp: pressed(this.regexpButton),
      wholeWord: pressed(this.wordButton),
    });
    if (query.eq(this.query)) return;
    this.query = query;
    this.markValidity();
    this.view.dispatch({ effects: setSearchQuery.of(query) });
  }

  private show(query: SearchQuery) {
    this.query = query;
    if (document.activeElement !== this.findInput) this.findInput.value = query.search;
    if (document.activeElement !== this.replaceInput) this.replaceInput.value = query.replace;
    setPressed(this.caseButton, query.caseSensitive);
    setPressed(this.regexpButton, query.regexp);
    setPressed(this.wordButton, query.wholeWord);
    this.markValidity();
  }

  private markValidity() {
    this.findInput.classList.toggle("is-invalid", this.query.search.length > 0 && !this.query.valid);
  }
}

function row() {
  const node = document.createElement("div");
  node.className = "quark-find-row";
  return node;
}

function input(placeholder: string, main: boolean) {
  const node = document.createElement("input");
  node.type = "text";
  node.className = "quark-find-input";
  node.placeholder = placeholder;
  node.setAttribute("aria-label", placeholder);
  node.spellcheck = false;
  if (main) node.setAttribute("main-field", "true");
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
};

function action(icon: string, title: string, run: () => void, className = "quark-find-button") {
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

function toggle(label: string, title: string, on: boolean) {
  const node = action(label, title, () => {});
  node.classList.add("quark-find-toggle");
  setPressed(node, on);
  return node;
}

function pressed(button: HTMLButtonElement) {
  return button.getAttribute("aria-pressed") === "true";
}

function setPressed(button: HTMLButtonElement, on: boolean) {
  button.setAttribute("aria-pressed", on ? "true" : "false");
}
