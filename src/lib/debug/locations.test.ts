// @ts-nocheck
import assert from "node:assert/strict";
import { findLocations } from "./locations.ts";

const python = '  File "C:\\work\\app.py", line 12, in <module>';
const node = "    at Object.<anonymous> (C:\\work\\app.js:4:1)";
const go = "\tC:/work/main.go:8 +0x25";
const rust = "thread 'main' panicked at src\\main.rs:4:5:";
const rustSpan = "  --> src/lib.rs:9:1";

const pythonHit = findLocations(python);
assert.equal(pythonHit.length, 1);
assert.equal(pythonHit[0].path, "C:\\work\\app.py");
assert.equal(pythonHit[0].line, 12);

const nodeHit = findLocations(node);
assert.equal(nodeHit.length, 1);
assert.equal(nodeHit[0].path, "C:\\work\\app.js");
assert.equal(nodeHit[0].line, 4);

const goHit = findLocations(go);
assert.equal(goHit.length, 1);
assert.equal(goHit[0].path, "C:/work/main.go");
assert.equal(goHit[0].line, 8);

const rustHit = findLocations(rust);
assert.equal(rustHit.length, 1);
assert.equal(rustHit[0].path, "src\\main.rs");
assert.equal(rustHit[0].line, 4);

const spanHit = findLocations(rustSpan);
assert.equal(spanHit.length, 1);
assert.equal(spanHit[0].path, "src/lib.rs");
assert.equal(spanHit[0].line, 9);

const php = "Fatal error: Uncaught Exception in C:\\work\\sandbox.php on line 28";
const phpHit = findLocations(php);
assert.equal(phpHit.length, 1);
assert.equal(phpHit[0].path, "C:\\work\\sandbox.php");
assert.equal(phpHit[0].line, 28);
const phpStack = "#0 C:/work/sandbox.php(14): order_total(Array)";
const phpStackHit = findLocations(phpStack);
assert.equal(phpStackHit.length, 1);
assert.equal(phpStackHit[0].line, 14);

assert.equal(findLocations("nothing to open").length, 0);
assert.equal(findLocations("    at Module._compile (node:internal/modules/cjs/loader:1:1)").length, 0);

console.log("location parser ok");
