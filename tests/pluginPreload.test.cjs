const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../plugin");
const entry = path.join(root, require("../plugin/plugin.json").preload);
const preload = new vm.Script(fs.readFileSync(entry, "utf8"), {
  filename: entry,
});

// No real renderer, database or desktop listeners in this test.
function boot({ dev = true, installed = true, fail } = {}) {
  const events = [];
  const window = { utools: { isDev: () => dev } };
  preload.runInNewContext({
    window,
    __dirname: root,
    console: { warn: () => events.push("warn") },
    require(id) {
      if (id === "fs") return { existsSync: () => installed };
      if (id === "path") return path;
      if (id === "./main") {
        events.push("main");
        if (fail === "main") throw Error("desktop startup failed");
        return {};
      }
      assert.equal(id, "./lib/webBridge");
      events.push("load");
      if (fail === "load") throw Error("bad module");
      return {
        capture() {
          events.push("capture");
          return () => {
            events.push("start");
            if (fail === "start") throw Error("bridge unavailable");
          };
        },
      };
    },
  });
  return events;
}

assert.deepEqual(boot({ dev: false }), ["main"]);
assert.deepEqual(boot({ installed: false }), ["main"]);
assert.deepEqual(boot(), ["load", "capture", "main", "start"]);
assert.deepEqual(boot({ fail: "load" }), ["load", "warn", "main"]);
assert.deepEqual(boot({ fail: "start" }), [
  "load",
  "capture",
  "main",
  "start",
  "warn",
]);
assert.throws(() => boot({ fail: "main" }), /desktop startup failed/);
console.log("开发版可选桥接、加载顺序、缺失及异常隔离通过");
