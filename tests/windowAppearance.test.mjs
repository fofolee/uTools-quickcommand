import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(
  new URL("../src/js/windowAppearance.js", import.meta.url)
);
const { supportsAcrylic } = await import(
  "data:text/javascript;base64," + source.toString("base64")
);
assert(supportsAcrylic("8.0.0", "darwin", undefined, "main"));
assert(supportsAcrylic("8.1.1", "win32", 22000, "main"));
assert(!supportsAcrylic("8.1.1", "win32", 19045, "main"));
assert(!supportsAcrylic("7.8.0", "darwin", undefined, "main"));
assert(!supportsAcrylic("8.0.0", "darwin", undefined, "detach"));
assert(!supportsAcrylic("8.0.0", "linux", undefined, "main"));
