// Browser-side transport for the unchanged dock and widget modules.
const listeners = new Map();
let native;
export const ipcRenderer = {
  on(channel, fn) {
    listeners.set(channel, fn);
  },
  sendTo(...args) {
    return native.sendTo(...args);
  },
};
// The readiness handshake uses Electron IPC, so run it in the owning preload.
export function whenReady(win, start, failed) {
  return native.whenReady(win.webContents.id, start, (message) =>
    failed(Error(message))
  );
}
export function watchForeground(update) {
  return native.watchForeground(update);
}
export function installWindows(transport) {
  native = transport;
  const host = window.utools;
  const create = (path, options, ready) => {
    const channel = "qc-" + path.split("/")[1];
    return native.create(path, options, ready, listeners.get(channel));
  };
  // These controllers capture the host at module initialization.
  window.utools = Object.create(host, {
    createBrowserWindow: { value: create },
  });
  try {
    window.openCommandDock = require("../../../plugin/lib/dock");
    window.desktopWidgets = require("../../../plugin/lib/widget");
  } finally {
    window.utools = host;
  }
}
