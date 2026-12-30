const { execFileSync } = require("child_process");
const timers = require("timers");

// Never hand a renderer that has run arbitrary require() calls to a second
// command. Only an untouched, preloaded window can be kept in reserve.
function createWindows(host) {
  let warm = false,
    spare,
    expiry,
    lastUse = 0;
  const windows = new Set();
  function open() {
    const w = host.createBrowserWindow(
      "lib/worker/index.html",
      {
        width: 400,
        height: 300,
        show: false,
        skipTaskbar: true,
        webPreferences: {
          preload: "lib/worker/preload.js",
          backgroundThrottling: false,
        },
      },
      () => {}
    );
    if (!w) throw Error("无法创建独立执行窗口");
    windows.add(w);
    return w;
  }
  function release(w, stop = false) {
    if (!windows.delete(w)) return;
    try {
      if (w.isDestroyed()) return;
      if (stop) stopChildren(w.webContents.getOSProcessId());
      w.destroy();
    } catch (e) {
      if (!w.isDestroyed()) w.destroy();
    }
  }
  function take() {
    if (spare && spare.isDestroyed()) {
      windows.delete(spare);
      spare = null;
    }
    const slot = spare || open();
    spare = null;
    timers.clearTimeout(expiry);
    const now = Date.now();
    warm = now - lastUse < 30000;
    lastUse = now;
    return slot;
  }
  function prepare() {
    if (warm && !spare && Date.now() - lastUse < 30000) {
      try {
        spare = open();
        expiry = timers.setTimeout(() => {
          if (spare) release(spare);
          spare = null;
        }, 30000);
      } catch {
        /* Preloading is optional. */
      }
    }
  }
  window.addEventListener(
    "pagehide",
    () => {
      timers.clearTimeout(expiry);
      for (const w of windows) release(w, w !== spare);
    },
    { once: true }
  );
  return { take, release, prepare };
}

// execSync cannot announce its children over IPC. Snapshot descendants before
// destroying the renderer, otherwise they may be reparented and escape stop.
function stopChildren(pid) {
  if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return;
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
        windowsHide: true,
        timeout: 2000,
        stdio: "ignore",
      });
      return;
    }
    const table = execFileSync("/bin/ps", ["-axo", "pid=,ppid="], {
      encoding: "utf8",
      timeout: 1500,
    });
    const children = new Map();
    for (const line of table.trim().split("\n")) {
      const [child, parent] = line.trim().split(/\s+/).map(Number);
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(child);
    }
    const queue = [pid];
    for (const parent of queue) queue.push(...(children.get(parent) || []));
    for (const child of queue.slice(1).reverse()) {
      try {
        process.kill(child, "SIGKILL");
      } catch {
        /* already exited */
      }
    }
  } catch (e) {
    console.warn("执行窗口进程清理失败", e.message);
  }
}
module.exports = { createWindows };
