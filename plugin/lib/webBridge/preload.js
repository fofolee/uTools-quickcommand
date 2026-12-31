// The web page loads the original UI controllers. Only native window creation,
// app-specific IPC and foreground observation live in Electron.
const roots = new Set(["quickcommand", "quickcomposer", "utools"]);
function exportsOf(win, added) {
  const exported = Object.create(null);
  for (const key of added) {
    if (roots.has(key) || !/^[a-zA-Z][$\w]*$/.test(key)) continue;
    const d = Object.getOwnPropertyDescriptor(win, key);
    if (!d?.enumerable || !("value" in d) || d.value === win) continue;
    exported[key] = d.value;
  }
  return exported;
}
module.exports = function webPreload(win, added) {
  const exported = exportsOf(win, added);
  const { createBrowserWindow } = win.utools;
  const { ipcRenderer } = require("electron");
  return function forPage() {
    const children = new Map(),
      watches = new Set(),
      requests = new Set();
    function create(path, options, ready, receive) {
      const kind = /^lib\/(dock|widget)\/index\.html$/.exec(path)?.[1];
      if (
        !kind ||
        options.webPreferences?.preload !== "lib/" + kind + "/preload.js"
      )
        throw Error("窗口路径不支持");
      const channel = "qc-" + kind;
      const child = createBrowserWindow(path, options, () => ready());
      const id = child.webContents.id;
      let closing;
      const onEvent = (event, action, data) => {
        if (event.senderId !== id) return;
        if (closing) {
          if (action === "disposed") destroy();
          return;
        }
        receive({ senderId: id }, action, data);
        if (action === "dispose") release();
      };
      function release() {
        clearTimeout(closing);
        ipcRenderer.removeListener(channel, onEvent);
        children.delete(id);
      }
      ipcRenderer.on(channel, onEvent);
      function destroy() {
        release();
        if (!child.isDestroyed()) child.destroy();
      }
      // 浏览器断开时已无法接收回调，由宿主等待组件清理子进程。
      function disconnect() {
        if (kind !== "widget" || child.isDestroyed()) return destroy();
        closing = setTimeout(destroy, 3000);
        try {
          ipcRenderer.sendTo(id, "qc-widget-state", { dispose: true });
        } catch {
          destroy();
        }
      }
      children.set(id, { channel, child, disconnect });
      // Keep the native instance and its methods on the plugin side.
      return {
        id: child.id,
        webContents: { id },
        destroy,
        ...Object.fromEntries(
          [
            "isDestroyed",
            "setBounds",
            "show",
            "showInactive",
            "focus",
            "setAlwaysOnTop",
          ]
            .filter((k) => typeof child[k] === "function")
            .map((k) => [k, (...args) => child[k](...args)])
        ),
      };
    }
    function whenReady(id, start, failed) {
      const entry = children.get(id);
      if (entry?.channel !== "qc-widget") throw Error("组件窗口不存在");
      return require("../host/windowReady").whenReady(
        entry.child,
        start,
        (err) => failed(err.message)
      );
    }
    function sendTo(id, channel, state) {
      const entry = children.get(id);
      if (
        !entry ||
        channel !== entry.channel + "-state" ||
        entry.child.isDestroyed()
      )
        return;
      ipcRenderer.sendTo(id, channel, state);
    }
    function watchForeground(update) {
      const stop = require("../dock/foreground").watchForeground(update);
      watches.add(stop);
      return () => {
        watches.delete(stop);
        stop();
      };
    }
    // 在宿主执行已由工作台确认的试跑，浏览器只接收结果，不向不透明 iframe 转发权限。
    async function runCommand(command, input, timeout, renderHtml) {
      if (!win.qcBridge?.runCommand) throw Error("开发版运行器尚未就绪");
      return win.qcBridge.runCommand(command, input, timeout, "mcp", renderHtml);
    }
    // 仅模型请求在宿主执行，工具调用、授权弹窗和编辑草稿仍属于发起请求的网页。
    function agentRound(messages, tools, config, target) {
      const controller = new AbortController();
      requests.add(controller);
      const stream = require("./agentStream")(
        require("../ai").requestAgentRound, controller, messages, tools, config, target
      );
      stream.done.then(() => requests.delete(controller));
      return stream.reader;
    }
    function composerSession() {
      return require("./composerSession")(win, requests);
    }
    function dispose() {
      for (const controller of requests) controller.abort();
      for (const stop of watches) stop();
      for (const child of children.values()) child.disconnect();
    }
    return {
      api: {
        ...exported,
        webNative: { create, sendTo, whenReady, watchForeground, runCommand, agentRound, composerSession },
      },
      dispose,
    };
  };
};
module.exports.exportsOf = exportsOf;
