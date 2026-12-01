import { listen } from "@tauri-apps/api/event";
import type { LspDiagnostic } from "./api";

type Handler = (path: string, diagnostics: LspDiagnostic[]) => void;

let starting: Promise<void> | null = null;
let handler: Handler = () => {};

export function ensureLspEvents(): Promise<void> {
  starting ??= listen<{ path: string; diagnostics: LspDiagnostic[] }>("lsp-diagnostics", (event) => {
    handler(event.payload.path, event.payload.diagnostics);
  }).then(() => undefined);
  return starting;
}

export function onLspDiagnostics(next: Handler) {
  handler = next;
}
