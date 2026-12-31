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

// HTTP 模型复用宿主的单轮请求，避免浏览器跨域预检阻断。工具仍由当前页面运行。
export function hostAgentRound(transport) {
  if (!transport?.agentRound) return;
  return async (messages, tools, config, signal, onStream, target) => {
    signal.throwIfAborted();
    const reader = transport.agentRound(messages, tools, config, target);
    const abort = () => reader.abort();
    signal.addEventListener("abort", abort, { once: true });
    try {
      for (;;) {
        const { chunk, result, error } = await reader.read();
        signal.throwIfAborted();
        if (chunk) onStream(chunk, false);
        if (error) throw Object.assign(Error(error.message), error);
        if (result) return result;
      }
    } catch (error) {
      if (!signal.aborted) abort();
      throw error;
    } finally {
      signal.removeEventListener("abort", abort);
    }
  };
}
