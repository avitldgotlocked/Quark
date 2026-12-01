import { Marked } from "marked";

const marked = new Marked({ gfm: true });

marked.use({
  renderer: {
    html() {
      return "";
    },
  },
});

export function renderMarkdown(source: string): string {
  const rendered = marked.parse(source, { async: false });
  const html = typeof rendered === "string" ? rendered : "";
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
}
