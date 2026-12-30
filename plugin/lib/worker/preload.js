require("ses");
const { ipcRenderer: ipc } = require("electron");
const { channel } = require("./protocol");
const { workerBridge } = require("./bridge");
const { observeResources } = require("./resources");
const { createRunContext } = require("../run/runContext");
const { runSandboxCode, CONSOLE_LEVELS } = require("../run/sandboxRunner");
const bindings = require("../run/bindings");
const { filterLite } = require("../host/utoolsLite");
const native = window.utools;
const local = require("../quickcommand/core");
window.lodashM = require("../shared/lodashMini");
window.quickcomposer = require("../quickcomposer");
window.quickcomposer.focusRecordedWindow = (...args) =>
  require("../recorder").focus(...args);
window.quickcomposer.pressRecordedControl = (...args) =>
  require("../recorder").press(...args);

ipc.once("qc-init", (event, id) => {
  let bridge,
    started = false;
  const { send } = channel(ipc, event.senderId, id, (type, msg) => {
    try {
      if (type === "reply") bridge?.reply(msg);
      if (type !== "start" || started) return;
      started = true;
      let value;
      const ctx = createRunContext(
        { runId: msg.runId },
        {
          onLog: (_, entry) => send("log", entry),
          onPids: (pids) => send("pids", pids),
          onClear: () => send("clear"),
          onIdleCheck: () => {
            if (!ctx.hasPendingWork()) ctx.finish();
          },
          onFinish: (detail) => send("finish", { error: detail.error, value }),
        }
      );
      bridge = workerBridge(send, ctx, msg);
      window.utools = Object.freeze({
        ...filterLite(native),
        ...bridge.utools,
      });
      window.quickcommand = { ...local, ...bridge.quickcommand };
      // A script may start a system dialog or an AppleScript and discard
      // its Promise. Keep these operations alive as well as UI bridge calls.
      for (const [key, fn] of Object.entries(local)) {
        if (typeof fn !== "function") continue;
        window.quickcommand[key] = function (...args) {
          const result = fn.apply(this, args);
          return result?.then ? ctx.trackPromise(result) : result;
        };
      }
      const vars = msg.input;
      if (msg.passwords) {
        const { flows, temporary } = msg.passwords;
        Object.assign(
          vars,
          require("../recorder/passwords")
            .createVault(native)
            .context(flows, temporary)
        );
      }
      for (const key of msg.probes) {
        vars[key] = (...args) => {
          if (args[1] === "cancelled") return ctx.isAborted;
          send("probe", {
            key,
            args: vars.__qcMask ? args.map(vars.__qcMask) : args,
          });
          return args[3];
        };
      }
      if (msg.logger)
        vars.console = Object.fromEntries(
          [...CONSOLE_LEVELS, "clear"].map((level) => [
            level,
            (...args) => send("console", { level, args }),
          ])
        );
      const sandboxBase = bindings(window.utools, window.quickcomposer);
      const check = observeResources(ctx);
      send("started");
      const report = (err) => {
        if (ctx.isFinished) return;
        const safe = vars.__qcMask ? vars.__qcMask(err) : err;
        ctx.recordError(safe);
        ctx._emitSandboxError?.(safe);
      };
      window.addEventListener("unhandledrejection", (e) => report(e.reason));
      process.on("unhandledRejection", report);
      const options = {
        code: msg.code,
        runContext: ctx,
        baseQuickcommand: window.quickcommand,
        sandboxBase,
        addVars: vars,
        callback: msg.output ? (...args) => send("output", args) : undefined,
      };
      if (msg.evaluate) {
        // Preserve the expression result for callers awaiting a managed run.
        // The runner records errors and drains pending callbacks before finish.
        try {
          const result = runSandboxCode({ ...options, awaitResult: true });
          ctx.trackPromise(
            Promise.resolve(result).then(
              (v) => {
                value = vars.__qcMask ? vars.__qcMask(v) : v;
              },
              () => {}
            )
          );
        } catch (e) {
          if (!ctx.getDetail().error) report(e);
        }
      } else runSandboxCode(options);
      check();
    } catch (e) {
      send("error", String(e.message || e));
    }
  });
  send("ready");
});
