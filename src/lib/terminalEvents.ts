import { listen } from "@tauri-apps/api/event";

type OutputHandler = (bytes: Uint8Array) => void;

const outputHandlers = new Map<number, OutputHandler>();
const outputQueues = new Map<number, Uint8Array[]>();
const exitHandlers = new Map<number, () => void>();
let starting: Promise<void> | null = null;

export function ensureTerminalEvents(): Promise<void> {
  starting ??= listenForTerminals();
  return starting;
}

export function subscribeTerminal(id: number, handler: OutputHandler): () => void {
  outputHandlers.set(id, handler);
  const queued = outputQueues.get(id);
  if (queued) {
    outputQueues.delete(id);
    for (const chunk of queued) handler(chunk);
  }
  return () => {
    if (outputHandlers.get(id) === handler) outputHandlers.delete(id);
  };
}

export function subscribeTerminalExit(id: number, handler: () => void): () => void {
  exitHandlers.set(id, handler);
  return () => {
    if (exitHandlers.get(id) === handler) exitHandlers.delete(id);
  };
}

async function listenForTerminals() {
  await listen<{ id: number; data: string }>("terminal-output", (event) => {
    const bytes = decodeBase64(event.payload.data);
    const handler = outputHandlers.get(event.payload.id);
    if (handler) {
      handler(bytes);
      return;
    }
    const queued = outputQueues.get(event.payload.id) ?? [];
    queued.push(bytes);
    outputQueues.set(event.payload.id, queued);
  });
  await listen<{ id: number }>("terminal-exit", (event) => {
    exitHandlers.get(event.payload.id)?.();
  });
}

function decodeBase64(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
