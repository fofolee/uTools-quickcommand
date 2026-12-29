const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const vm = require("node:vm");
const layout = require("../plugin/lib/dock/layout");
const { validSetting, trialMinutes } = require("../plugin/lib/dock/settings");
assert.ok(validSetting("enabled", false));
assert.ok(validSetting("autoStart", true));
assert.ok(validSetting("size", 34));
assert.ok(!validSetting("size", 100));
assert.ok(!validSetting("autoStart", "false"));
assert.ok(!validSetting("codes", true));
const ipcRenderer = new EventEmitter();
const windows = [];
const area = { x: -1400, y: 30, width: 1400, height: 850 };
let cursor = { x: -500, y: 600 };
let saved, payload;
ipcRenderer.sendTo = (id, channel, data) => {
  assert.equal(channel, "qc-dock-state");
  assert.equal(id, windows.length);
  payload = data;
};
const utools = {
  showNotification: () => assert.fail("试用到期应静默关闭"),
  getDisplayNearestPoint: () => ({ workArea: area }),
  getCursorScreenPoint: () => cursor,
  dbStorage: {
    getItem: () => saved,
    setItem: (key, value) => {
      saved = value;
    },
  },
  createBrowserWindow(path, options, ready) {
    const win = {
      webContents: { id: windows.length + 1 },
      ready,
      setBounds(box) {
        this.box = box;
      },
      showInactive() {
        this.visible = true;
      },
      destroy() {
        this.closed = true;
      },
      isDestroyed() {
        return !!this.closed;
      },
    };
    windows.push(win);
    return win;
  },
};
let now = 0;
const timers = new Map();
function advance(ms) {
  now += ms;
  for (const [fn, deadline] of timers) {
    if (deadline <= now) {
      timers.delete(fn);
      fn();
    }
  }
}
const context = {
  setTimeout(fn, ms) { timers.set(fn, now + ms); return fn; },
  clearTimeout(fn) { timers.delete(fn); },
  require: (id) => (id === "electron" ? { ipcRenderer } : layout),
  module: {},
  utools,
};
vm.runInNewContext(fs.readFileSync(require.resolve("../plugin/lib/dock"), "utf8"), context);
const lite = { module: {}, utools, window: { lodashM: require("lodash") } };
vm.runInNewContext(fs.readFileSync(require.resolve("../plugin/lib/host/utoolsLite"), "utf8"), lite);
context.utools = lite.module.exports();
assert.equal(context.utools.createBrowserWindow, undefined);

const received = [];
let update,
  stopped = 0;
const config = { items: [{ code: "a" }], size: 34, labels: true, autoHide: true };
const open = (initial = config) =>
  context.module.exports(initial, {
    activate: (action, code, paths) => received.push(paths ? [action, code, paths] : [action, code]),
    change: (action, code) => received.push([action, code]),
    catalog: () => [{ code: "b" }],
    subscribe: (fn) => {
      update = fn;
      return () => stopped++;
    },
  });
const send = (id, action, value) => ipcRenderer.emit("qc-dock", { senderId: id }, action, value);
open();
open();
windows.forEach((win) => win.ready());
assert.ok(windows[0].closed && !windows[0].visible);
assert.ok(windows[1].visible);
send(1, "run", { code: "a" });
send(2, "run", { code: "b" });
send(2, "run", { code: "a" });
update({ ...config, items: [{ code: "a", disabled: true }] });
send(2, "run", { code: "a" });
send(2, "context", "a");
assert.equal(payload.menu, "a");
send(1, "command", "edit");
send(2, "command", "locate");
send(2, "context", "a");
send(2, "command", "edit");
assert.deepEqual(received, [
  ["run", "a"],
  ["locate", "a"],
  ["edit", "a"],
]);
send(2, "context", "a");
send(2, "context", null);
assert.equal(received.length, 3);
send(2, "context", "a");
send(2, "command", "remove");
assert.deepEqual(received.at(-1), ["pin", "a"]);
cursor = { x: -2, y: 555 };
send(2, "drop", { x: 10, y: 10 });
assert.equal(saved.edge, "right");
send(2, "hide", true);
assert.equal(windows[1].box.x, -2);
send(2, "hide", false);
assert.equal(windows[1].box.x, saved.x);
send(2, "edit", true);
assert.equal(payload.catalog[0].code, "b");
assert.equal(windows[1].box.width, 324);
update(config);
send(2, "run", { code: "a", paths: ["/a.txt"] });
assert.deepEqual(received.at(-1), ["run", "a", ["/a.txt"]]);
send(2, "close");
assert.equal(stopped, 2);
const controls = open();
windows[2].ready();
assert.equal(windows[2].box.x, saved.x);
assert.equal(windows[2].box.y, saved.y);
send(3, "edit", true);
assert.equal(payload.catalog[0].code, "b");
send(3, "edit", false);
update({ ...config, items: [] });
assert.ok(payload.editing);
controls.close();
assert.ok(windows[2].closed);
assert.equal(stopped, 3);
assert.throws(() => context.module.exports(config, {
  subscribe() { throw new Error("订阅失败"); },
}), /订阅失败/);
assert.ok(windows.at(-1).closed);
const trial = { ...config, trialMinutes };
const startTrial = () => {
  const controls = open(trial);
  windows.at(-1).ready();
  return controls;
};
startTrial();
advance(120_000);
update({ ...trial, size: 44 });
advance(179_999);
assert.ok(!windows.at(-1).closed);
advance(1);
assert.ok(windows.at(-1).closed);
assert.equal(timers.size, 0);
const early = startTrial();
advance(60_000);
early.close();
assert.equal(timers.size, 0);
startTrial();
advance(240_000);
assert.ok(!windows.at(-1).closed);
update({ ...config, trialMinutes: 0 });
advance(600_000);
assert.ok(!windows.at(-1).closed);
assert.equal(timers.size, 0);
update(trial);
advance(300_000);
assert.ok(windows.at(-1).closed);
console.log("悬浮栏 5 分钟试用、提前关闭、重开、会员转换通过");
for (const edge of ["left", "right", "top", "bottom"]) {
  const placement = layout.fit({ width: 240, height: 140 }, area, { edge });
  const bar = layout.bounds(placement, true);
  assert.ok(
    bar.x >= area.x && bar.y >= area.y && bar.x + bar.width <= 0 && bar.y + bar.height <= 880
  );
  assert.ok(bar.width === 2 || bar.height === 2);
}
console.log("Dock 窗口、权限、停靠与位置恢复通过");

let switchApp, watcherStops = 0, launched;
context.require = id => id === "./match" ? require("../plugin/lib/dock/match") : {
  watchForeground(fn) {
    switchApp = fn;
    return () => watcherStops++;
  },
};
const rule = { app: ["Safari.app", "chrome.exe"], title: "/docs/i" };
const model = { ...config, matchApps: true, candidates: [
  { code: "a", rules: [rule] },
  { code: "b", rules: [rule, rule] },
  { code: "c", rules: [{ app: ["Safari.app"] }] },
  { code: "d", rules: [{ ...rule, title: "/[/" }] },
]};
const handle = context.module.exports(model, {
  subscribe(fn) { update = fn; return () => {}; },
  activate(...args) { launched = args; },
  catalog: () => [],
});
const win = windows.at(-1);
win.ready();
const codes = () => payload.items.map(item => item.code);
switchApp({ app: "Safari.app", title: "Docs", id: 12 });
assert.deepEqual(codes(), ["a", "b", "c"]);
assert.equal(payload.candidates, undefined);
switchApp({ app: "Safari.app", title: "Docs", id: 13 });
switchApp({ app: "uTools.app" });
send(win.webContents.id, "run", { code: "b" });
assert.equal(launched[3].id, 13);
switchApp({ app: "Safari.app" });
assert.deepEqual(codes(), ["a", "c"]);
switchApp({ app: "CHROME.EXE", title: "docs" });
assert.deepEqual(codes(), ["a", "b"]);
switchApp({ app: "Finder.app" });
assert.deepEqual(codes(), ["a"]);
launched = null;
send(win.webContents.id, "run", { code: "b" });
assert.equal(launched, null);
update({ ...model, matchApps: false });
assert.equal(watcherStops, 1);
update(model);
switchApp({ app: "Safari.app" });
assert.deepEqual(codes(), ["a", "c"]);
handle.close();
assert.equal(watcherStops, 2);
for (const vertical of [false, true]) {
  const size = length => layout.dimensions({ ...config, items: Array(length), vertical }, false);
  const [main, cross] = vertical ? ["height","width"] : ["width","height"];
  assert.equal(size(7)[main], size(8)[main]);
  assert.ok(size(8)[cross] > size(7)[cross]);
  assert.equal(size(28)[cross], size(100)[cross]);
}
console.log("应用匹配、去重、窗口上下文、监听清理和双向换行通过");
