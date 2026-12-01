<script lang="ts">
  import File from "@lucide/svelte/icons/file";
  import FileCode from "@lucide/svelte/icons/file-code";
  import FileImage from "@lucide/svelte/icons/file-image";
  import FileJson from "@lucide/svelte/icons/file-json";
  import FileText from "@lucide/svelte/icons/file-text";
  import FileType from "@lucide/svelte/icons/file-type";

  let { name, size = 15 }: { name: string; size?: number } = $props();

  const marks: Record<string, { mark: string; color: string }> = {
    js: { mark: "JS", color: "#d4b106" },
    mjs: { mark: "JS", color: "#d4b106" },
    cjs: { mark: "JS", color: "#d4b106" },
    jsx: { mark: "JSX", color: "#d4b106" },
    ts: { mark: "TS", color: "#3178c6" },
    mts: { mark: "TS", color: "#3178c6" },
    cts: { mark: "TS", color: "#3178c6" },
    tsx: { mark: "TSX", color: "#3178c6" },
    php: { mark: "PHP", color: "#777bb4" },
    py: { mark: "PY", color: "#3572a5" },
    rb: { mark: "RB", color: "#cc342d" },
    rs: { mark: "RS", color: "#dea584" },
    go: { mark: "GO", color: "#00add8" },
    java: { mark: "JA", color: "#b07219" },
    kt: { mark: "KT", color: "#a97bff" },
    c: { mark: "C", color: "#555555" },
    h: { mark: "H", color: "#555555" },
    cpp: { mark: "C+", color: "#f34b7d" },
    cc: { mark: "C+", color: "#f34b7d" },
    hpp: { mark: "H+", color: "#f34b7d" },
    cs: { mark: "C#", color: "#178600" },
    html: { mark: "<>", color: "#e34c26" },
    htm: { mark: "<>", color: "#e34c26" },
    css: { mark: "CSS", color: "#563d7c" },
    scss: { mark: "SCSS", color: "#c6538c" },
    vue: { mark: "V", color: "#41b883" },
    svelte: { mark: "SV", color: "#ff3e00" },
    sh: { mark: "SH", color: "#89e051" },
    ps1: { mark: "PS", color: "#012456" },
    sql: { mark: "SQL", color: "#e38c00" },
    lua: { mark: "LUA", color: "#000080" },
    toml: { mark: "TOML", color: "#9c4221" },
    yaml: { mark: "YML", color: "#cb171e" },
    yml: { mark: "YML", color: "#cb171e" },
  };

  let extension = $derived(name.includes(".") ? (name.split(".").pop()?.toLowerCase() ?? "") : "");
  let known = $derived(marks[extension] ?? null);
  let image = $derived(["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp"].includes(extension));
  let json = $derived(extension === "json" || extension === "jsonc");
  let text = $derived(["md", "txt", "rst", "log"].includes(extension));
  let font = $derived(["ttf", "otf", "woff", "woff2"].includes(extension));
  let color = $derived(
    known?.color ?? (image ? "#a074c4" : json ? "#cbcb41" : text ? "#519aba" : font ? "#9b59b6" : extension ? "#6c9eff" : "currentColor"),
  );
</script>

<span class="file-type" style:color={color}>
  {#if known}
    <span class="file-mark">{known.mark}</span>
  {:else if image}
    <FileImage {size} />
  {:else if json}
    <FileJson {size} />
  {:else if text}
    <FileText {size} />
  {:else if font}
    <FileType {size} />
  {:else if extension}
    <FileCode {size} />
  {:else}
    <File {size} />
  {/if}
</span>

<style>
  .file-type {
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
  }

  .file-mark {
    display: grid;
    place-items: center;
    width: 16px;
    height: 14px;
    overflow: hidden;
    font-size: 7px;
    font-weight: 700;
    letter-spacing: -0.04em;
    line-height: 1;
  }
</style>
