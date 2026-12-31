import assert from "node:assert/strict";

const storage = new Map([
  ["qc:recentNodes", JSON.stringify(["d", "a", "d", "#demo", "unknown"])],
]);
const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
});
try {
  const { commonNodes, recordNode, togglePin, reorderPin } = await import(
    "../src/js/composer/canvas/recent.js"
  );
  const index = new Map(Array.from("abcdefghij", (id) => [id, id]));
  assert.deepEqual(commonNodes(index), ["d", "a"]);
  for (const id of "bbbbcccdefghi") recordNode(id);
  assert.deepEqual(commonNodes(index), ["i", "h", "b", "c", "d", "g"]);
  togglePin("h");
  togglePin("a");
  reorderPin("a", "h");
  assert.deepEqual(commonNodes(index), ["a", "h", "i", "g", "b", "c"]);
  togglePin("#child");
  recordNode("#child");
  assert.ok(!storage.get("qc:commonNodes").includes("#child"));
  for (const id of "bcdef") togglePin(id);
  assert.deepEqual(commonNodes(index), ["a", "h", "b", "c", "d", "e", "f"]);
  const reloaded = await import("../src/js/composer/canvas/recent.js?reopen");
  assert.deepEqual(reloaded.commonNodes(index), commonNodes(index));
  index.delete("h");
  assert.deepEqual(commonNodes(index), ["a", "b", "c", "d", "e", "f"]);
  storage.set(
    "qc:commonNodes",
    JSON.stringify({
      pins: [],
      usage: [
        { id: "a", score: 1, at: Date.now() },
        { id: "b", score: 1, at: Date.now() },
        { id: "c", score: 10, at: Date.now() - 120 * 86400000 },
        { id: "d", score: 1, at: Date.now() },
      ],
    })
  );
  const older = await import("../src/js/composer/canvas/recent.js?older");
  assert.deepEqual(older.commonNodes(index), ["a", "b", "d", "c"]);
} finally {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else delete globalThis.localStorage;
}
console.log(
  "常用节点的迁移、置顶排序、最近使用、频率衰减、上下文过滤与去重通过"
);
