<script lang="ts">
  import { onMount } from "svelte";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { isExternalHref } from "$lib/paths";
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
    const raw = anchor.getAttribute("href")?.trim();
    if (!raw || raw.startsWith("#")) return;
    event.preventDefault();
    event.stopPropagation();
    if (isExternalHref(raw)) {
      void openUrl(raw.startsWith("//") ? `https:${raw}` : raw);
      return;
    }
    if (anchor.closest(".markdown-preview")) {
      window.dispatchEvent(new CustomEvent("quark-open-link", { detail: raw }));
    }
  }

  onMount(() => {
    const previousOpen = window.open;
    window.open = (url) => {
      if (url) void openUrl(String(url));
      return null;
    };
    return () => {
      window.open = previousOpen;
    };
  });
</script>

<svelte:window
  oncontextmenu={(event) => event.preventDefault()}
  onkeydown={blockInspect}
  onclickcapture={openOutside}
  onauxclickcapture={openOutside}
/>

{@render children()}
