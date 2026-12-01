<script lang="ts">
  import KeyRound from "@lucide/svelte/icons/key-round";
  import X from "@lucide/svelte/icons/x";

  let {
    error = "",
    initialUsername = "",
    initialRemember = true,
    onSubmit,
    onCancel,
  }: {
    error?: string;
    initialUsername?: string;
    initialRemember?: boolean;
    onSubmit: (username: string, secret: string, remember: boolean) => void;
    onCancel: () => void;
  } = $props();

  let username = $state("");
  let secret = $state("");
  let remember = $state(true);
  let localError = $state("");
  let input = $state<HTMLInputElement | undefined>(undefined);
  let secretInput = $state<HTMLInputElement | undefined>(undefined);

  $effect.pre(() => {
    username = initialUsername;
    remember = initialRemember;
  });

  $effect(() => {
    (initialUsername ? secretInput : input)?.focus();
  });

  function submit(event: Event) {
    event.preventDefault();
    if (!username.trim() || !secret) {
      localError = "Enter a username and a password or token.";
      return;
    }
    localError = "";
    onSubmit(username.trim(), secret, remember);
  }
</script>

<div class="backdrop" role="presentation">
  <form class="dialog" onsubmit={submit}>
    <header>
      <span class="dialog-title"><KeyRound size={16} /><h2>Sign in to Git</h2></span>
      <button type="button" class="icon-button" aria-label="Close" onclick={onCancel}><X size={14} /></button>
    </header>
    <p>Git needs a username and a password or personal access token for this remote. Signing in again replaces a saved login that is wrong.</p>
    <input
      bind:this={input}
      bind:value={username}
      placeholder="Username"
      autocomplete="username"
      spellcheck="false"
      onkeydown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
    />
    <input
      bind:this={secretInput}
      bind:value={secret}
      type="password"
      placeholder="Password or token"
      autocomplete="current-password"
      onkeydown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
    />
    <label><input type="checkbox" bind:checked={remember} /> Remember in Git</label>
    {#if localError || error}
      <p class="error">{localError || error}</p>
    {/if}
    <div class="actions">
      <button type="button" onclick={onCancel}>Cancel</button>
      <button type="submit" class="primary">Sign in</button>
    </div>
  </form>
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
    width: min(380px, calc(100vw - 32px));
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    background: var(--panel);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 8px;
  }

  header,
  .dialog-title,
  label {
    display: flex;
    align-items: center;
  }

  header {
    justify-content: space-between;
  }

  .dialog-title {
    gap: 8px;
  }

  h2 {
    margin: 0;
    font-size: 16px;
    color: var(--text);
  }

  p {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.4;
  }

  label {
    gap: 8px;
    color: var(--text);
    font-size: 13px;
  }

  label input {
    width: auto;
  }

  .icon-button,
  button.primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .icon-button {
    width: 26px;
    height: 26px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    color: var(--muted);
  }

  button.primary {
    border-color: var(--accent);
  }

  input,
  button {
    border: 1px solid var(--border);
    background: var(--hover);
    color: inherit;
    border-radius: 4px;
    padding: 6px 8px;
  }

  button {
    cursor: pointer;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .error {
    color: var(--error);
  }
</style>
