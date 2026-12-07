// @ts-nocheck
import assert from "node:assert/strict";
import { isExternalHref, resolveDocumentLink } from "./paths.ts";

assert.equal(isExternalHref("https://nodejs.org"), true);
assert.equal(isExternalHref("mailto:dev@example.com"), true);
assert.equal(isExternalHref("//example.com/docs"), true);
assert.equal(isExternalHref("EXTENSIONS.md"), false);

assert.equal(
  resolveDocumentLink("C:\\repo\\README.md", "EXTENSIONS.md", "C:\\repo"),
  "C:\\repo\\EXTENSIONS.md",
);
assert.equal(
  resolveDocumentLink("C:\\repo\\docs\\guide.md", "../EXTENSIONS.md", "C:\\repo"),
  "C:\\repo\\EXTENSIONS.md",
);
assert.equal(
  resolveDocumentLink("C:\\repo\\README.md", "EXTENSIONS.md#install", "C:\\repo"),
  "C:\\repo\\EXTENSIONS.md",
);
assert.equal(
  resolveDocumentLink("C:\\repo\\README.md", "/src/lib/api.ts", "C:\\repo"),
  "C:\\repo\\src\\lib\\api.ts",
);
assert.equal(
  resolveDocumentLink("C:\\repo\\README.md", "file:///C:/repo/EXTENSIONS.md", "C:\\repo"),
  "C:\\repo\\EXTENSIONS.md",
);
assert.equal(resolveDocumentLink("/home/repo/README.md", "./EXTENSIONS.md", "/home/repo"), "/home/repo/EXTENSIONS.md");
assert.equal(resolveDocumentLink("C:\\repo\\README.md", "https://example.com", "C:\\repo"), null);
assert.equal(resolveDocumentLink("C:\\repo\\README.md", "#features", "C:\\repo"), null);

console.log("document links ok");
