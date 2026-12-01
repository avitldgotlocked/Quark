<script lang="ts">
  import Box from "@lucide/svelte/icons/box";
  import Braces from "@lucide/svelte/icons/braces";
  import Circle from "@lucide/svelte/icons/circle";
  import Hash from "@lucide/svelte/icons/hash";
  import Heading from "@lucide/svelte/icons/heading";
  import SquareFunction from "@lucide/svelte/icons/square-function";

  type SymbolItem = { name: string; line: number; endLine?: number; depth: number; kind?: string };

  function kindIcon(kind: string | undefined) {
    if (!kind) return Circle;
    if (["fn", "function", "method", "new"].includes(kind)) return SquareFunction;
    if (["class", "struct", "interface", "enum", "type"].includes(kind)) return Box;
    if (["const", "var", "field"].includes(kind)) return Hash;
    if (kind === "heading" || /^h\d$/.test(kind)) return Heading;
    if (kind === "rule") return Braces;
    return Circle;
  }

  let {
    symbols,
    currentLine = 1,
    onOpen,
  }: {
    symbols: SymbolItem[];
    currentLine?: number;
    onOpen: (line: number) => void;
  } = $props();

  let root: HTMLDivElement | undefined;

  let current = $derived.by(() => {
    const matches = symbols.filter((symbol) => symbol.line <= currentLine && currentLine <= (symbol.endLine ?? symbol.line));
    return matches[matches.length - 1] ?? null;
  });

  $effect(() => {
    currentLine;
    current;
    root?.querySelector("[data-current]")?.scrollIntoView({ block: "nearest" });
  });

  function isCurrent(symbol: SymbolItem): boolean {
    return current?.line === symbol.line && current.name === symbol.name && current.depth === symbol.depth;
  }
</script>

<div class="outline" bind:this={root}>
  {#if symbols.length === 0}
    <p>No symbols</p>
  {/if}
  {#each symbols as symbol (`${symbol.line}:${symbol.name}:${symbol.depth}`)}
    {@const Icon = kindIcon(symbol.kind)}
    <button
      type="button"
      class:current={isCurrent(symbol)}
      data-current={isCurrent(symbol) ? "" : undefined}
      style:padding-left={`${6 + symbol.depth * 12}px`}
      title={`${symbol.kind ? symbol.kind + " · " : ""}${symbol.name} · line ${symbol.line}`}
      onclick={() => onOpen(symbol.line)}
    >
      <Icon size={14} />
      <span class="name">{symbol.name}</span>
      <span class="line">{symbol.line}</span>
    </button>
  {/each}
</div>

<style>
  .outline {
    display: flex;
    flex-direction: column;
    padding: 4px 0 12px;
  }

  button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 24px;
    padding-right: 8px;
    border: 0;
    background: transparent;
    color: var(--fg);
    text-align: left;
    cursor: pointer;
    user-select: none;
  }

  button:hover {
    background: var(--hover);
    color: var(--text);
  }

  button.current {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    box-shadow: inset 2px 0 0 var(--accent);
    color: var(--text);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .line {
    flex: none;
    color: var(--muted);
    font-size: 11px;
  }

  p {
    margin: 8px 12px;
    color: var(--muted);
    user-select: none;
  }
</style>
