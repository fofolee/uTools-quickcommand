import assert from "node:assert/strict";
import { effectScope } from "vue";
import {
  checkEnvironment,
  report,
  requirements,
  useEnvironment,
} from "../src/js/composer/canvas/environment.js";

const mac = {
  platform: "darwin",
  compiler: true,
  features: { swift: { cached: false } },
  permissions: { accessibility: true, input: false, screen: false },
};
const win = {
  platform: "win32",
  compiler: false,
  features: {
    window: { cached: true },
    automation: { cached: false },
    recorder: { cached: false },
  },
};
const check = (data, op) =>
  report(
    data,
    requirements(
      data.platform,
      op === "record" ? op : { op: "quickcomposer." + op }
    )
  );
assert.deepEqual(
  check(mac, "macos.tools.fillInput").map((r) => r.level),
  ["info", "ok"]
);
assert.deepEqual(
  check(mac, "record")
    .map((r) => r.action)
    .filter(Boolean),
  ["input"]
);
assert.deepEqual(
  check(mac, "macos.tools.clickText")
    .map((r) => r.action)
    .filter(Boolean),
  ["screen"]
);
assert.deepEqual(
  check({ ...mac, compiler: false }, "macos.app.launch").map((r) => r.action),
  ["copy"]
);
assert.deepEqual(check(mac, "windows.window.setFocus"), []);
assert.deepEqual(check(win, "macos.app.launch"), []);
assert.equal(check(win, "windows.window.setFocus")[0].level, "ok");
assert.equal(check(win, "windows.automation.click")[0].action, "framework");
assert.equal(check(win, "record")[0].action, "framework");
assert.equal(requirements("linux", "record"), undefined);

const previous = globalThis.window;
try {
  let calls = 0,
    builds = 0;
  globalThis.window = Object.assign(new EventTarget(), {
    processPlatform: "darwin",
    quickcomposer: {
      environment: {
        prepare: async () => {
          builds++;
        },
        check: async () => {
          calls++;
          return structuredClone(mac);
        },
      },
    },
  });
  const scope = effectScope();
  scope.run(() => useEnvironment(() => "all"));
  await checkEnvironment();
  assert.equal(builds, 0);
  const views = scope.run(() =>
    Array.from({ length: 20 }, () =>
      useEnvironment(() => ({ op: "quickcomposer.macos.tools.fillInput" }))
    )
  );
  await checkEnvironment();
  assert.equal(calls, 1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(builds, 1);
  assert.ok(views.every((v) => v.rows.value[0].level === "ok"));
  mac.features.swift.cached = true;
  window.dispatchEvent(new Event("qc-automation-built"));
  await checkEnvironment();
  assert.equal(calls, 2);
  assert.ok(views.every((v) => v.rows.value[0].level === "ok"));
  scope.stop();
  window.dispatchEvent(new Event("focus"));
  await checkEnvironment();
  assert.equal(calls, 2);
  const requests = [];
  window.processPlatform = "win32";
  window.quickcomposer.environment = {
    check: async () => ({ ...structuredClone(win), compiler: "v4.0" }),
    prepare: async (key) => {
      requests.push(key);
      if (key === "recorder") throw Error("模拟录制器编译失败");
    },
  };
  const windows = effectScope();
  const [automation, recorder] = windows.run(() => [
    useEnvironment(() => ({ op: "quickcomposer.windows.automation.click" })),
    useEnvironment(() => "record"),
    useEnvironment(() => ({ op: "quickcomposer.windows.window.setFocus" })),
    useEnvironment(() => ({ op: "quickcomposer.windows.browser.open" })),
  ]);
  await checkEnvironment();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(requests.sort(), ["automation", "recorder"]);
  assert.equal(automation.rows.value[0].level, "ok");
  assert.match(recorder.rows.value[0].message, /编译失败/);
  windows.stop();
} finally {
  globalThis.window = previous;
}
console.log("录制和自动化环境检测、权限范围与缓存刷新通过");

// Exercise the Windows detector with a virtual Framework installation, without launching csc.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { win32 as path } from "node:path";
const require = createRequire(import.meta.url);
const module = { exports: {} };
const missing = new Set(["csc.exe"]);
runInNewContext(readFileSync(require.resolve("../plugin/lib/csharp"), "utf8"), {
  module,
  __dirname: "C:\\plugin\\lib\\csharp",
  process: {
    arch: "x64",
    platform: "win32",
    env: { WINDIR: "C:\\Windows", ProgramFiles: "C:\\Program Files" },
  },
  require(name) {
    if (name === "../files/nativeCache")
      return require("../plugin/lib/files/nativeCache");
    if (name === "path") return path;
    if (name === "fs")
      return {
        readFileSync: (file) => file,
        existsSync: (file) =>
          !file.startsWith("cache") && !missing.has(path.basename(file)),
      };
    if (name === "../files/paths")
      return {
        getQuickcommandDataDir: () => "cache",
      };
    return require(name);
  },
});
const { inspect } = module.exports;
assert.equal(inspect().compiler, false);
missing.clear();
assert.equal(inspect().compiler, "v4.0");
missing.add("UIAutomationClient.dll");
const status = inspect();
assert.match(status.features.recorder.issue, /UIAutomationClient/);
assert.equal(status.features.automation.issue, status.features.recorder.issue);
assert.equal(status.features.window.issue, "");
