<script lang="ts">
  import { findLocations } from "$lib/debug/locations";

  let {
    text = "",
    onOpen,
  }: {
    text?: string;
    onOpen: (path: string, line: number) => void;
  } = $props();

  let scroller = $state<HTMLDivElement | undefined>(undefined);
  const lines = $derived(text.length === 0 ? [] : text.split(/\r?\n/));

  $effect(() => {
    text;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  });
</script>

<div class="output" bind:this={scroller} data-selectable>
  {#if lines.length === 0}
    <p>Debug output from the program you start will show up here.</p>
  {:else}
    {#each lines as line, index (index)}
      {@const spots = findLocations(line)}
      {#if spots.length > 0}
        <button type="button" onclick={() => onOpen(spots[0].path, spots[0].line)}>{line || " "}</button>
      {:else}
        <span>{line || " "}</span>
      {/if}
    {/each}
  {/if}
</div>

<style>
  .output {
    height: 100%;
    overflow: auto;
    padding: 8px 10px;
    background: var(--bg);
    color: var(--fg);
    font-family: Consolas, "Cascadia Mono", ui-monospace, monospace;
    font-size: 12px;
    line-height: 1.45;
    white-space: pre-wrap;
  }

  p {
    margin: 0;
    color: var(--muted);
    font-family: "Segoe UI", sans-serif;
    user-select: none;
  }

  button,
  span {
    display: block;
    width: 100%;
    text-align: left;
  }

  button {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }

  button:hover {
    text-decoration: underline;
  }
</style>
