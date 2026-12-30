const { ui, dialogs, windowMethods } = require("./protocol");
const fs = require("fs");
const path = require("path");

// Only the historical synchronous uTools window commands require a blocking
// reply. IPC carries all arguments. The unique empty file encodes just a bit.
function ackPath(dir, id, result) {
  return path.join(dir, String(id) + (result ? ".yes" : ".no"));
}
function waitForAck(dir, id) {
  const yes = ackPath(dir, id, true),
    no = ackPath(dir, id, false);
  const until = Date.now() + 3000;
  let pause =
    typeof SharedArrayBuffer !== "undefined" &&
    new Int32Array(new SharedArrayBuffer(4));
  while (Date.now() < until) {
    if (fs.existsSync(yes)) return true;
    if (fs.existsSync(no)) return false;
    if (pause)
      try {
        Atomics.wait(pause, 0, 0, 2);
      } catch {
        pause = null;
      }
  }
  throw Error("主窗口未响应");
}

function mapArgs(value, fn) {
  if (typeof value === "function") return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapArgs(v, fn));
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    if (Object.hasOwn(value, "__qcCallback")) return fn(value.__qcCallback);
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, mapArgs(v, fn)])
    );
  }
  return value;
}

function workerBridge(send, ctx, config) {
  let seq = 0;
  const handlers = new Map();
  const keyListener = {},
    subInput = {};
  function call(method, ...args) {
    if (method === "listenKeydown") ctx.trackTimer(keyListener, () => {});
    if (method === "removeListener") ctx.untrackTimer(keyListener);
    const id = ++seq;
    const params = mapArgs(args, (fn) => {
      const key = ++seq;
      handlers.set(key, fn);
      return { __qcCallback: key };
    });
    const request = { method, id, args: params };
    if (windowMethods.has(method)) {
      send("api", request);
      const result = waitForAck(config.dir, id);
      if (result && method === "setSubInput")
        ctx.trackTimer(subInput, () => {});
      if (method === "removeSubInput") ctx.untrackTimer(subInput);
      return result;
    }
    if (!dialogs.has(method) && method !== "askAI") {
      send("api", request);
      return;
    }
    const pending = new Promise((resolve, reject) => {
      handlers.set(id, (value, error) => {
        handlers.delete(id);
        if (error) reject(new Error(error));
        else resolve(value);
      });
      send("api", request);
    });
    return method === "askAI" ? ctx.trackPromise(pending) : pending;
  }
  const proxy = (names) =>
    Object.fromEntries([...names].map((k) => [k, call.bind(null, k)]));
  return {
    quickcommand: proxy(ui),
    utools: {
      ...proxy(config.methods),
      getWindowType: () => config.windowType,
    },
    reply({ id, args }) {
      if (!ctx.isAborted) handlers.get(id)?.(...args);
    },
  };
}

// UI components are shared by commands; only the owner may dismiss a dialog.
let dialogOwner, waitOwner, inputOwner;
function hostBridge(host, ctx, send, dir) {
  const listeners = new Set();
  function clearKeys() {
    for (const fn of listeners) document.removeEventListener("keydown", fn);
    listeners.clear();
  }
  const api = window.quickcommand;
  function release() {
    clearKeys();
    if (inputOwner === ctx) {
      inputOwner = null;
      host.removeSubInput();
    }
    if (waitOwner === ctx) {
      waitOwner = null;
      api.closeWaitButton();
    }
    if (dialogOwner === ctx) {
      dialogOwner = null;
      window.closeCommandDialog?.();
    }
  }
  async function request({ id, method, args }) {
    if (!Number.isSafeInteger(id) || ctx.isFinished) return;
    if (!ui.has(method) && !windowMethods.has(method))
      throw Error("不支持的主窗口接口");
    const reply = (id, ...args) => {
      if (!ctx.isFinished) send("reply", { id, args });
    };
    const params = mapArgs(args, (key) => (...values) => {
      const args = values.map((v) =>
        v instanceof KeyboardEvent
          ? Object.fromEntries(
              [
                "key",
                "code",
                "keyCode",
                "ctrlKey",
                "altKey",
                "shiftKey",
                "metaKey",
                "repeat",
              ].map((k) => [k, v[k]])
            )
          : v
      );
      reply(key, ...args);
    });
    if (windowMethods.has(method)) {
      if (method === "setSubInput") {
        if (inputOwner && inputOwner !== ctx)
          throw Error("其他命令正在使用输入栏");
        inputOwner = ctx;
      }
      if (method === "removeSubInput") inputOwner = null;
      const result = host[method](...params);
      fs.closeSync(fs.openSync(ackPath(dir, id, result), "wx", 0o600));
      return;
    }
    if (method === "listenKeydown") {
      listeners.add(params[0]);
      document.addEventListener("keydown", params[0]);
      return;
    }
    if (method === "removeListener") return clearKeys();
    if (method === "showWaitButton") {
      if (waitOwner && waitOwner !== ctx)
        throw Error("其他命令正在使用等待按钮");
      waitOwner = ctx;
    }
    if (method === "closeWaitButton") {
      if (waitOwner !== ctx) return;
      waitOwner = null;
    }
    if (method === "updateSelectList" && dialogOwner !== ctx) return;
    try {
      if (dialogs.has(method)) {
        if (dialogOwner) throw Error("其他命令正在使用输入框");
        dialogOwner = ctx;
      }
      const result = await api[method](...params);
      if (dialogs.has(method) || method === "askAI") reply(id, result);
    } catch (err) {
      if (!dialogs.has(method) && method !== "askAI") throw err;
      reply(id, null, String(err.message || err));
    } finally {
      if (dialogs.has(method) && dialogOwner === ctx) dialogOwner = null;
    }
  }
  return { request, release };
}
module.exports = { workerBridge, hostBridge };
