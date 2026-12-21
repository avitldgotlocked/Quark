<script lang="ts">
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import Bug from "@lucide/svelte/icons/bug";
  import Pause from "@lucide/svelte/icons/pause";
  import Play from "@lucide/svelte/icons/play";
  import Square from "@lucide/svelte/icons/square";
  import type { DebugFrame, DebugVariable } from "$lib/api";

  let {
    status = "idle",
    frames = [],
    variables = [],
    selectedFrame = null,
    onStart,
    onContinue,
    onStop,
    onPause,
    onStepOver,
    onStepIn,
    onStepOut,
    onSelectFrame,
  }: {
    status?: "idle" | "running" | "paused";
    frames?: DebugFrame[];
    variables?: DebugVariable[];
    selectedFrame?: number | null;
    onStart: () => void;
    onContinue: () => void;
    onStop: () => void;
    onPause: () => void;
    onStepOver: () => void;
    onStepIn: () => void;
    onStepOut: () => void;
    onSelectFrame: (frame: DebugFrame) => void;
  } = $props();

  const paused = $derived(status === "paused");
  const active = $derived(status !== "idle");
</script>

<div class="debug">
  <div class="toolbar">
    {#if paused}
      <button type="button" title="Continue" aria-label="Continue" onclick={onContinue}><Play size={14} /></button>
    {:else}
      <button type="button" title="Start debugging" aria-label="Start debugging" onclick={onStart} disabled={status === "running"}><Play size={14} /></button>
    {/if}
    <button type="button" title="Step over" aria-label="Step over" onclick={onStepOver} disabled={!paused}><ArrowDown size={14} /></button>
    <button type="button" title="Step in" aria-label="Step in" onclick={onStepIn} disabled={!paused}><ArrowRight size={14} /></button>
    <button type="button" title="Step out" aria-label="Step out" onclick={onStepOut} disabled={!paused}><ArrowUp size={14} /></button>
    <button type="button" title="Pause" aria-label="Pause" onclick={onPause} disabled={status !== "running"}><Pause size={14} /></button>
    <button type="button" title="Stop" aria-label="Stop" onclick={onStop} disabled={!active}><Square size={14} /></button>
  </div>
  {#if !active}
    <p class="empty"><Bug size={14} /> Set a breakpoint, then start debugging the open file.</p>
  {:else}
    <h3>Call stack</h3>
    {#if frames.length === 0}
      <p class="hint">{status === "running" ? "Running" : "Paused"}</p>
    {:else}
      <ul>
        {#each frames as frame (frame.id)}
          <li>
            <button type="button" class:selected={frame.id === selectedFrame} onclick={() => onSelectFrame(frame)}>
              <span>{frame.name}</span>
              <small>{frame.path ? `${frame.path.split(/[\\/]/).pop()}:${frame.line}` : ""}</small>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <h3>Variables</h3>
    {#if variables.length === 0}
      <p class="hint">{paused ? "No local variables" : "Paused frames show variables"}</p>
    {:else}
      <ul class="variables">
        {#each variables as item, index (`${item.name}:${index}`)}
          <li><code>{item.name}</code> <span>{item.value}</span> {#if item.typeName}<small>{item.typeName}</small>{/if}</li>
        {/each}
      </ul>
    {/if}
  {/if}
</div>

<style>
  .debug {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    padding: 8px;
    overflow: auto;
  }

  .toolbar {
    display: flex;
    gap: 4px;
  }

  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--fg);
    cursor: pointer;
  }

  button:hover:not(:disabled) {
    background: var(--hover);
  }

  button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .empty,
  .hint {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    color: var(--muted);
  }

  h3 {
    margin: 4px 0 0;
    font-size: 12px;
    font-weight: 650;
    color: var(--text);
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li button {
    width: 100%;
    height: auto;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 6px;
  }

  li button.selected {
    background: var(--hover);
    color: var(--text);
  }

  small {
    color: var(--muted);
  }

  .variables li {
    display: flex;
    gap: 6px;
    align-items: baseline;
    padding: 2px 0;
    min-width: 0;
  }

  .variables span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  code {
    color: var(--accent);
  }
</style>
