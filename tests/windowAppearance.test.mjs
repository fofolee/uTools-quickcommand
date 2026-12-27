import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(
  new URL("../src/js/windowAppearance.js", import.meta.url)
);
const { supportsAcrylic, glassAppearance } = await import(
  "data:text/javascript;base64," + source.toString("base64")
);
assert(supportsAcrylic("8.0.0", "darwin", undefined, "main"));
assert(supportsAcrylic("8.1.1", "win32", 22000, "main"));
assert(!supportsAcrylic("8.1.1", "win32", 19045, "main"));
assert(!supportsAcrylic("7.8.0", "darwin", undefined, "main"));
assert(!supportsAcrylic("8.0.0", "darwin", undefined, "detach"));
assert(!supportsAcrylic("8.0.0", "linux", undefined, "main"));

const options = readFileSync(
  new URL("../src/js/options/themes.js", import.meta.url)
);
const { themes, themeBackground } = await import(
  "data:text/javascript;base64," + options.toString("base64")
);
assert.equal(new Set(themes.map(t => t.id)).size, themes.length);
for (const theme of themes) {
  assert.equal(theme.glassEffect, 1);
  for (const dark of [true, false]) {
    assert(!themeBackground(theme, dark, true).includes("linear-gradient"));
    assert(themeBackground(theme, dark, false).includes("linear-gradient"));
  }
  assert.deepEqual(glassAppearance(true, true, 7, "wallpaper", theme), {
    blur: 7,
    acrylic: true,
  });
}
assert.deepEqual(glassAppearance(false, true, 8), { blur: 0, acrylic: false });
assert.deepEqual(glassAppearance(true, true, 0), { blur: 0, acrylic: false });
assert.deepEqual(glassAppearance(true, false, 5), { blur: 5, acrylic: false });
assert.deepEqual(glassAppearance(true, true, 6, "wallpaper"), {
  blur: 6,
  acrylic: false,
});
assert.deepEqual(glassAppearance(true, true, null), { blur: 6, acrylic: true });

const cardOptions = readFileSync(
  new URL("../src/js/options/cardAppearance.js", import.meta.url)
);
const { activeCardAppearance, defaultCardAppearance } = await import(
  "data:text/javascript;base64," + cardOptions.toString("base64")
);
const root = { profile: {}, isVIP: true };
assert.equal(activeCardAppearance(root), defaultCardAppearance);
root.profile.cardAppearance = { ...defaultCardAppearance, preset: "plain" };
assert.equal(activeCardAppearance(root).preset, "plain");
root.isVIP = false;
assert.equal(activeCardAppearance(root).preset, "classic");
root.previewCard = { ...defaultCardAppearance, preset: "launcher" };
assert.equal(activeCardAppearance(root).preset, "launcher");
assert.equal(root.profile.cardAppearance.preset, "plain");
