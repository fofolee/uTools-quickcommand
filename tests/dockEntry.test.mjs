import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/js/dockEntry.js", import.meta.url));
const { createDockEntry } = await import("data:text/javascript;base64," + source.toString("base64"));
let shown = 0, destination;
const targets = [], payloads = [];
const host = {
  showMainWindow() { shown++; },
  redirect(target, ...args) { targets.push(target); payloads.push(args); return true; },
};
const entry = createDockEntry(host);
const navigate = event => { destination = event.code; };
const home = { code: "configuration", from: "redirect" };

// 关键词直跳不预先显示主窗口，不等待主页，也不注册临时指令。
entry.redirect("排序");
assert.equal(shown, 0);
assert.deepEqual(payloads[0], []);
assert.deepEqual(targets, [["快捷命令", "排序"]]);
entry.enter({ code: "key_sort", from: "redirect" }, navigate);
assert.equal(destination, "key_sort");
assert.ok(await entry.resume());
entry.redirect("排序");
assert.deepEqual(targets[1], targets[0]);

entry.leave();
destination = null;
const first = entry.resume();
assert.equal(shown, 1);
assert.deepEqual(targets[2], ["快捷命令", "快捷命令"]);
assert.equal(await entry.resume(), false);
entry.enter(home, navigate);
assert.ok(await first);
assert.equal(destination, null);
entry.leave();
const interrupted = entry.resume();
entry.enter({ code: "configuration", from: "main" }, navigate);
assert.equal(await interrupted, false);
assert.equal(destination, "configuration");
entry.leave();
const closing = entry.resume();
entry.cancel();
assert.equal(await closing, false);
const before = shown;
for (const input of ["测试文本", { type: "files", data: ["/a", "/b"] }, { type: "img", data: "data:image/png;base64,AA==" }]) {
  entry.redirect("匹配命令", input);
  assert.deepEqual(targets.at(-1), ["快捷命令", "匹配命令"]);
  assert.deepEqual(payloads.at(-1), [input]);
}
assert.equal(shown, before);
host.redirect = () => false;
assert.throws(() => entry.redirect("排序"), /无法打开/);
await assert.rejects(entry.resume(), /无法打开/);
console.log("Dock 关键词直跳、原生主页唤醒、重复点击、打断及关闭清理通过");
