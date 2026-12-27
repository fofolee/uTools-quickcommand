const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const vm = require("node:vm");

const ipcRenderer = new EventEmitter();
const windows = [];
ipcRenderer.sendTo = (id, channel, payload) => {
  assert.equal(channel, "qc-dock-init");
  assert.equal(payload.items.length, 1);
  assert.equal(id, windows.length);
};
const utools = {
  isDarkColors: () => true,
  createBrowserWindow(path, options, ready) {
    const win = {
      webContents: { id: windows.length + 1 },
      ready,
      show() { this.visible = true; },
      destroy() { this.closed = true; },
      isDestroyed() { return !!this.closed; },
    };
    windows.push(win);
    return win;
  },
};
const context = { require: () => ({ ipcRenderer }), module: {}, utools };
vm.runInNewContext(fs.readFileSync(require.resolve("../plugin/lib/dock"), "utf8"), context);
const received = [];
const open = () => context.module.exports([{ code: "a" }], code => received.push(code));
const click = (senderId, code = "a") => ipcRenderer.emit("qc-dock-run", { senderId }, code);
open();
open();
windows.forEach(win => win.ready());
assert.ok(windows[0].closed && !windows[0].visible);
assert.ok(windows[1].visible);
click(1);
click(2, "b");
click(2);
windows[1].destroy();
click(2);
assert.deepEqual(received, ["a"]);
