import { type Extension } from "@codemirror/state";
import { EditorView, ViewPlugin } from "@codemirror/view";

export function minimapExtension(): Extension {
  return ViewPlugin.fromClass(
    class {
      canvas: HTMLCanvasElement;
      constructor(private view: EditorView) {
        this.canvas = document.createElement("canvas");
        this.canvas.className = "cm-minimap";
        this.canvas.addEventListener("mousedown", (event) => this.jump(event));
        view.dom.appendChild(this.canvas);
        this.paint();
      }
      update(update: { docChanged: boolean; viewportChanged: boolean; geometryChanged: boolean }) {
        if (update.docChanged || update.viewportChanged || update.geometryChanged) this.paint();
      }
      paint() {
        const doc = this.view.state.doc;
        const width = 64;
        const height = Math.max(this.view.dom.clientHeight, 1);
        const ratio = window.devicePixelRatio || 1;
        this.canvas.width = width * ratio;
        this.canvas.height = height * ratio;
        this.canvas.style.width = `${width}px`;
        this.canvas.style.height = `${height}px`;
        const context = this.canvas.getContext("2d");
        if (!context) return;
        context.scale(ratio, ratio);
        context.clearRect(0, 0, width, height);
        const lines = Math.max(doc.lines, 1);
        const row = height / lines;
        context.fillStyle = getComputedStyle(this.view.dom).color || "#abb2bf";
        for (let number = 1; number <= lines; number += 1) {
          const length = Math.min(doc.line(number).text.length, 120);
          context.globalAlpha = 0.45;
          context.fillRect(2, (number - 1) * row, Math.max(2, (length / 120) * (width - 4)), Math.max(row - 0.5, 1));
        }
      }
      jump(event: MouseEvent) {
        const bounds = this.canvas.getBoundingClientRect();
        const ratio = (event.clientY - bounds.top) / Math.max(bounds.height, 1);
        const line = Math.min(this.view.state.doc.lines, Math.max(1, Math.ceil(ratio * this.view.state.doc.lines)));
        this.view.dispatch({
          selection: { anchor: this.view.state.doc.line(line).from },
          scrollIntoView: true,
        });
        this.view.focus();
      }
      destroy() {
        this.canvas.remove();
      }
    },
  );
}
