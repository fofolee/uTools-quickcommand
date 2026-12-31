// uTools can coalesce load callbacks for concurrent windows with the same
// URL. Probe the target webContents; never retry application data or code.
const { ipcRenderer: ipc } = require("electron");
const timers = require("timers");
const channel = "qc-window-ready";

function announceReady() {
  ipc.on(channel, (event, id) => ipc.sendTo(event.senderId, channel + id));
}

function whenReady(win, start, failed) {
  const id = win.webContents.id;
  const name = channel + id;
  const deadline = Date.now() + 10000;
  // 已排队的就绪回包可能在解除订阅之后送达。
  let settled = false;
  function cancel() {
    settled = true;
    timers.clearInterval(timer);
    ipc.removeListener(name, ready);
  }
  function ready(event) {
    if (settled || event.senderId !== id) return;
    cancel();
    try {
      if (win.isDestroyed()) throw Error("窗口已关闭");
      start();
    } catch (err) {
      failed(err);
    }
  }
  ipc.on(name, ready);
  const timer = timers.setInterval(() => {
    if (settled) return;
    try {
      if (win.isDestroyed() || Date.now() >= deadline)
        throw Error("窗口加载失败");
      ipc.sendTo(id, channel, id);
    } catch (err) {
      cancel();
      failed(err);
    }
  }, 60);
  return cancel;
}
module.exports = { announceReady, whenReady };
