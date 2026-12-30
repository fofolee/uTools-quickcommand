const { ipcRenderer: ipc } = require("electron");
const timers = require("timers");
const { randomUUID } = require("crypto");
const fs = require("fs"),
  os = require("os"),
  path = require("path");
const { createWindows } = require("./windows");
const { channel, windowMethods } = require("./protocol");
const { hostBridge } = require("./bridge");
const { workerBindings } = require("../recorder/passwords");

module.exports = function createHost(host) {
  const windows = createWindows(host);
  function execute(code, vars, ctx, { callback, evaluate = false } = {}) {
    if (ctx.isFinished) return Promise.reject(new Error("运行已结束"));
    const { console: logger, __qcPassword, __qcMask, ...input } = vars;
    const probes = new Map();
    for (const [key, value] of Object.entries(input)) {
      if (typeof value === "function") {
        probes.set(key, value);
        delete input[key];
      }
    }
    const id = randomUUID();
    let w, connection, bridge, dir, release;
    let deadline, monitor, hello;
    let done = false,
      launched = false;
    let settle, fail;
    const pending = new Promise((resolve, reject) => {
      settle = resolve;
      fail = reject;
    });
    ctx.trackPromise(pending);
    function finish(err, result, stop = false) {
      if (done) return;
      done = true;
      timers.clearTimeout(deadline);
      timers.clearInterval(monitor);
      timers.clearInterval(hello);
      release?.();
      connection?.close();
      try {
        bridge?.release();
      } catch (e) {
        console.warn(e);
      }
      if (w) windows.release(w, stop);
      if (dir) fs.rm(dir, { recursive: true, force: true }, () => {});
      if (!ctx.isFinished) {
        if (err && stop) {
          ctx.recordError(err);
          try {
            callback?.(null, err.message);
          } catch (e) {
            console.warn(e);
          }
        }
        if (!ctx.managedCompletion)
          ctx.finishWhenIdle(err ? { status: "error", error: err } : {});
      }
      if (err) fail(err);
      else settle(result);
    }
    const fatal = (e) =>
      finish(e instanceof Error ? e : new Error(String(e)), undefined, true);
    release = ctx.trackDisposer(() =>
      finish(ctx.signal.reason || new Error("运行已终止"), undefined, true)
    );
    function launch() {
      if (done) return;
      const pid = w.webContents.getOSProcessId();
      if (!pid || pid === process.pid) throw Error("独立进程不可用");

      connection.send("start", {
        dir,
        code,
        input,
        runId: ctx.runId,
        windowType: host.getWindowType(),
        methods: [...windowMethods].filter(
          (key) => typeof host[key] === "function"
        ),
        probes: [...probes.keys()],
        passwords: workerBindings(__qcPassword),
        evaluate,
        output: !!callback,
        logger: !!logger,
      });
    }
    function receive(type, msg) {
      if (done || ctx.isFinished) return;
      try {
        switch (type) {
          case "ready":
            if (launched) return;
            launched = true;
            timers.clearInterval(hello);
            launch();

            break;
          case "started":
            timers.clearTimeout(deadline);
            windows.prepare();
            break;
          case "log":
            ctx.appendLog(msg);
            break;
          case "clear":
            ctx.clearLogs();
            break;
          case "pids":
            ctx.setRemotePids(msg);
            break;
          case "output":
            callback?.(...msg);
            break;
          case "console":
            logger?.[msg.level]?.(...msg.args);
            break;
          case "api":
            bridge.request(msg).catch(fatal);
            break;
          case "probe":
            probes.get(msg.key)?.(...msg.args);
            break;
          case "error":
            fatal(msg);
            break;
          case "finish":
            finish(msg.error ? new Error(msg.error) : null, msg.value);
            break;
        }
      } catch (e) {
        fatal(e);
      }
    }
    try {
      w = windows.take();
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "qc-run-"));
      connection = channel(ipc, w.webContents.id, id, receive);
      bridge = hostBridge(host, ctx, connection.send, dir);
      deadline = timers.setTimeout(() => fatal("独立执行窗口启动超时"), 10000);
      monitor = timers.setInterval(() => {
        try {
          if (w.isDestroyed() || w.webContents.isCrashed())
            fatal("独立执行窗口已退出");
        } catch (e) {
          fatal(e);
        }
      }, 1000);
      // uTools may report did-finish-load before the preload listens.
      // Only the empty handshake is retried. User code is dispatched once.
      hello = timers.setInterval(() => {
        try {
          if (!w.isDestroyed()) ipc.sendTo(w.webContents.id, "qc-init", id);
        } catch (e) {
          fatal(e);
        }
      }, 60);
    } catch (e) {
      fatal(e);
    }
    return pending;
  }
  return { execute };
};
