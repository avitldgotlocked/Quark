<script lang="ts">
  import { onMount } from "svelte";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import "../app.css";

  let { children } = $props();

  function blockInspect(event: KeyboardEvent) {
    const key = event.key.toLowerCase();
    const inspect = event.ctrlKey && event.shiftKey && (key === "i" || key === "j" || key === "c");
    if (!inspect) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function linkTarget(event: Event): HTMLAnchorElement | null {
    const target = event.target;
    if (!(target instanceof Element)) return null;
    return target.closest("a");
  }

  function openOutside(event: MouseEvent) {
    const anchor = linkTarget(event);
    if (!anchor) return;
    const raw = anchor.getAttribute("href");
    if (!raw || raw.startsWith("#")) return;
    event.preventDefault();
    event.stopPropagation();
    const url = anchor.href;
    if (!/^(https?:|mailto:)/i.test(url)) return;
    void openUrl(url);
  }

  onMount(() => {
    const previousOpen = window.open;
    window.open = (url) => {
      if (url) void openUrl(String(url));
      return null;
    };
    document.addEventListener("click", openOutside, true);
    document.addEventListener("auxclick", openOutside, true);
    return () => {
      window.open = previousOpen;
      document.removeEventListener("click", openOutside, true);
      document.removeEventListener("auxclick", openOutside, true);
    };
  });
</script>

<svelte:window oncontextmenu={(event) => event.preventDefault()} onkeydown={blockInspect} />

{@render children()}
