<script lang="ts">
  import type { UpdateProgress } from "$lib/api";

  let {
    version,
    manual = false,
    progress = null,
    error = "",
    onClose,
  }: {
    version: string;
    manual?: boolean;
    progress?: UpdateProgress | null;
    error?: string;
    onClose: () => void;
  } = $props();

  const percent = $derived(
    progress && progress.stage === "download" && progress.total > 0
      ? Math.max(0, Math.min(100, Math.round((progress.received / progress.total) * 100)))
      : null,
  );

  function amount(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
</script>

<div class="backdrop" role="presentation">
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="update-title">
    {#if manual}
      <h2 id="update-title">Update Quark manually</h2>
      <p>This copy of Quark was built from source, so it cannot replace itself.</p>
      <p>Open the project folder, get the latest source, and run:</p>
      <pre>make install</pre>
      <p>That needs Node.js, Rust, and the WebKit libraries you used the first time.</p>
      <div class="actions">
        <button type="button" class="primary" onclick={onClose}>Close</button>
      </div>
    {:else}
      <h2 id="update-title">Updating to {version}</h2>
      {#if error}
        <p class="error">{error}</p>
        <div class="actions">
          <button type="button" class="primary" onclick={onClose}>Close</button>
        </div>
      {:else}
        <p>
          {#if progress?.stage === "permission"}
            Waiting for permission. Approve the system password prompt to continue.
          {:else if progress?.stage === "install"}
            Installing. This step does not report a percentage.
          {:else if progress?.stage === "restart"}
            Restarting Quark.
          {:else if percent !== null}
            Downloading {amount(progress?.received ?? 0)} of {amount(progress?.total ?? 0)}
          {:else}
            Downloading
          {/if}
        </p>
        <div class="track" aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent ?? undefined}>
          {#if percent !== null}
            <span class="fill" style:width="{percent}%"></span>
          {:else}
            <span class="fill busy"></span>
          {/if}
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.45);
  }

  .dialog {
    width: min(420px, calc(100vw - 32px));
    padding: 16px;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
  }

  h2 {
    margin: 0 0 8px;
    font-size: 16px;
    font-weight: 650;
  }

  p {
    margin: 0 0 10px;
    line-height: 1.45;
  }

  pre {
    margin: 0 0 10px;
    padding: 8px 10px;
    background: var(--bg);
    border-radius: 4px;
    font-family: inherit;
  }

  .error {
    color: var(--error);
  }

  .track {
    height: 8px;
    overflow: hidden;
    background: var(--hover);
    border-radius: 99px;
  }

  .fill {
    display: block;
    height: 100%;
    background: var(--accent);
  }

  .busy {
    width: 40%;
    animation: slide 1.1s ease-in-out infinite;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
  }

  button {
    border: 0;
    border-radius: 4px;
    padding: 6px 12px;
    cursor: pointer;
  }

  .primary {
    background: var(--accent);
    color: var(--bg, #111);
  }

  @keyframes slide {
    0% { transform: translateX(-120%); }
    100% { transform: translateX(280%); }
  }
</style>
