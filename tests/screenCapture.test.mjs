import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const source = await readFile(
  new URL(
    "../plugin/lib/quickcomposer/simulate/screenCapture.js",
    import.meta.url
  ),
  "utf8"
);
const png = "data:image/png;base64,cG5n";

// 不读取真实桌面或剪贴板，分别模拟三种旧版宿主。
function load(platform, utools) {
  const calls = [];
  const module = { exports: {} };
  const mocks = {
    child_process: {
      execFile(cmd, args, done) {
        calls.push(cmd);
        done(null, "");
      },
    },
    "../../csharp": {
      runCsharpFeature: async (feature) => calls.push(feature),
    },
    fs: {
      readFile: (_, done) => done(null, Buffer.from("png")),
      unlink: (_, done) => done(null),
      writeFileSync: (path, data, encoding) =>
        calls.push([path, data, encoding]),
    },
  };
  vm.runInNewContext(source, {
    module,
    process: { platform },
    window: { utools },
    require: (name) => mocks[name] || require(name),
  });
  return { ...module.exports, calls };
}

const host = {
  getPrimaryDisplay: () => ({ id: 0 }),
  async captureDisplay({ displayId }) {
    assert.equal(displayId, 0);
    return [
      { display: { id: 2 }, image: { toDataURL: () => "wrong display" } },
      { display: { id: 0 }, image: { toDataURL: () => png } },
    ];
  },
  screenCapture: (done) => done("area"),
  copyImage: (url) => assert.equal(url, png),
};
const api = load("darwin", host);
assert.equal(await api.captureScreen(), png);
assert.equal(await api.captureScreen("area"), "area");
assert.equal(await api.captureScreenToClipboard(), png);
await api.captureScreenToFile("fullscreen", "test.png");
assert.deepEqual(api.calls, [["test.png", "cG5n", "base64"]]);
host.captureDisplay = async () => [];
await assert.rejects(api.captureScreen(), /主屏幕截图/);
host.captureDisplay = async () => {
  throw Error("权限不足");
};
await assert.rejects(api.captureScreen(), /权限不足/);
assert.equal(api.calls.length, 1);
for (const [platform, calls] of [
  ["darwin", ["screencapture"]],
  ["win32", ["utils"]],
  ["linux", ["which", "gnome-screenshot"]],
]) {
  const legacy = load(platform, {});
  assert.equal(await legacy.captureScreen(), png);
  assert.deepEqual(legacy.calls, calls);
}
console.log("主屏幕截图、手动框选、保存、剪贴板和三平台旧版回退通过");
