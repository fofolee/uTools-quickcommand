const { formatError, liteError } = require("./format");

const CONSOLE_LEVELS = ["log", "info", "warn", "error", "debug"];
const activeContextStack = [];
let globalHandlersInstalled = false;

function getCurrentContext() {
  for (let i = activeContextStack.length - 1; i >= 0; i -= 1) {
    const ctx = activeContextStack[i];
    if (ctx && !ctx.isFinished) return ctx;
  }
  return null;
}

function pushActiveContext(ctx) {
  if (!ctx) return;
  activeContextStack.push(ctx);
}

function popActiveContext(ctx) {
  const idx = activeContextStack.lastIndexOf(ctx);
  if (idx >= 0) activeContextStack.splice(idx, 1);
}

function installGlobalErrorRouter() {
  if (globalHandlersInstalled) return;
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
    return;
  }
  globalHandlersInstalled = true;

  window.addEventListener("error", (event) => {
    const ctx = getCurrentContext();
    if (!ctx) return;
    const err = event?.error || event?.message || "未捕获异常";
    ctx.recordError(err);
    ctx._emitSandboxError?.(err);
  });

  window.addEventListener("unhandledrejection", (event) => {
    const ctx = getCurrentContext();
    if (!ctx) return;
    const err = event?.reason || "未捕获的 Promise 异常";
    ctx.recordError(err);
    ctx._emitSandboxError?.(err);
  });
}

function wrapChildProcess(rawChildProcess, runContext) {
  if (!rawChildProcess || !runContext) return rawChildProcess;
  const wrapped = Object.assign({}, rawChildProcess);
  const trackChild = (child) => {
    if (child && Number.isInteger(child.pid)) {
      runContext.trackPid(child.pid);
      const cleanup = () => runContext.untrackPid(child.pid);
      child.once?.("close", cleanup);
      child.once?.("exit", cleanup);
      child.once?.("error", cleanup);
    }
    return child;
  };
  for (const method of ["spawn", "exec", "execFile", "fork"]) {
    if (typeof rawChildProcess[method] === "function") {
      wrapped[method] = (...args) => trackChild(rawChildProcess[method](...args));
    }
  }
  return wrapped;
}

function wrapFetch(rawFetch, runContext) {
  if (typeof rawFetch !== "function" || !runContext) return rawFetch;
  return (input, init) => {
    const nextInit =
      init && typeof init === "object" ? { ...init } : {};
    if (!nextInit.signal) {
      nextInit.signal = runContext.signal;
    }
    const promise = rawFetch(input, nextInit);
    return runContext.trackPromise(promise);
  };
}

function wrapAxios(rawAxios, runContext) {
  if (typeof rawAxios !== "function" || !runContext) return rawAxios;
  const attachSignal = (config) => {
    if (!config || typeof config !== "object") return { signal: runContext.signal };
    if (config.signal) return config;
    return { ...config, signal: runContext.signal };
  };
  const wrapped = (arg1, arg2) => {
    const promise =
      typeof arg1 === "string"
        ? rawAxios(arg1, attachSignal(arg2))
        : rawAxios(attachSignal(arg1));
    return runContext.trackPromise(promise);
  };
  Object.keys(rawAxios).forEach((key) => {
    const value = rawAxios[key];
    if (typeof value === "function") {
      if (["get", "delete", "head", "options"].includes(key)) {
        wrapped[key] = (url, config) =>
          runContext.trackPromise(rawAxios[key](url, attachSignal(config)));
      } else if (["post", "put", "patch"].includes(key)) {
        wrapped[key] = (url, data, config) =>
          runContext.trackPromise(rawAxios[key](url, data, attachSignal(config)));
      } else {
        wrapped[key] = value.bind(rawAxios);
      }
    } else {
      wrapped[key] = value;
    }
  });
  return wrapped;
}

function wrapTimers(rawQuickcommand, runContext) {
  const nativeSetTimeout = globalThis.setTimeout.bind(globalThis);
  const nativeClearTimeout = globalThis.clearTimeout.bind(globalThis);
  const nativeSetInterval = globalThis.setInterval.bind(globalThis);
  const nativeClearInterval = globalThis.clearInterval.bind(globalThis);

  const setTimeoutFn = (callback, ms, ...args) => {
    if (runContext.isAborted || runContext.isFinished) return null;
    const handle = nativeSetTimeout(() => {
      if (runContext.isAborted || runContext.isFinished) {
        runContext.untrackTimer(handle);
        return;
      }
      pushActiveContext(runContext);
      try {
        const ret = typeof callback === "function" ? callback(...args) : undefined;
        if (ret && typeof ret.catch === "function") {
          runContext.trackPromise(
            ret.catch((err) => {
              runContext.recordError(err);
              runContext._emitSandboxError?.(err);
            })
          );
        }
      } catch (err) {
        runContext.recordError(err);
        runContext._emitSandboxError?.(err);
      } finally {
        popActiveContext(runContext);
        runContext.untrackTimer(handle);
      }
    }, ms);
    runContext.trackTimer(handle, nativeClearTimeout);
    return handle;
  };

  const clearTimeoutFn = (handle) => {
    if (handle === null || handle === undefined) return;
    runContext.untrackTimer(handle);
    nativeClearTimeout(handle);
  };

  const setIntervalFn = (callback, ms, ...args) => {
    if (runContext.isAborted || runContext.isFinished) return null;
    const handle = nativeSetInterval(() => {
      if (runContext.isAborted || runContext.isFinished) {
        clearIntervalFn(handle);
        return;
      }
      pushActiveContext(runContext);
      try {
        const ret = typeof callback === "function" ? callback(...args) : undefined;
        if (ret && typeof ret.catch === "function") {
          runContext.trackPromise(
            ret.catch((err) => {
              runContext.recordError(err);
              runContext._emitSandboxError?.(err);
            })
          );
        }
      } catch (err) {
        runContext.recordError(err);
        runContext._emitSandboxError?.(err);
      } finally {
        popActiveContext(runContext);
      }
    }, ms);
    runContext.trackTimer(handle, nativeClearInterval);
    return handle;
  };

  const clearIntervalFn = (handle) => {
    if (handle === null || handle === undefined) return;
    runContext.untrackTimer(handle);
    nativeClearInterval(handle);
  };

  return {
    setTimeout: setTimeoutFn,
    clearTimeout: clearTimeoutFn,
    setInterval: setIntervalFn,
    clearInterval: clearIntervalFn,
  };
}

function wrapQuickcommandApi(baseQuickcommand, runContext, timers) {
  const cloned =
    typeof window !== "undefined" && window.lodashM?.cloneDeep
      ? window.lodashM.cloneDeep(baseQuickcommand)
      : { ...baseQuickcommand };

  cloned.signal = runContext.signal;
  cloned.setTimeout = timers.setTimeout;
  cloned.clearTimeout = timers.clearTimeout;
  cloned.asyncSleep = (ms) =>
    new Promise((resolve) => {
      if (runContext.isAborted || runContext.isFinished) return resolve();
      const handle = timers.setTimeout(resolve, ms);
      runContext.trackDisposer(() => {
        timers.clearTimeout(handle);
        resolve();
      });
    });

  if (typeof baseQuickcommand.runCode === "function") {
    cloned.runCode = (code, options = {}) => {
      const opts =
        options && typeof options === "object"
          ? { ...options, runContext }
          : { runContext };
      return runContext.trackPromise(baseQuickcommand.runCode(code, opts));
    };
  }

  return cloned;
}

function buildConsole(runContext, externalConsole, legacyCallback, mask) {
  const out = {};
  for (const level of CONSOLE_LEVELS) {
    out[level] = (...args) => {
      if (runContext.isAborted || runContext.isFinished) return;
      if (mask) args = args.map(mask);
      runContext.appendLog({ level, stream: "console", args });
      if (typeof externalConsole?.[level] === "function") {
        externalConsole[level](...args);
      }
      if (typeof legacyCallback === "function") {
        if (level === "error") {
          legacyCallback(null, args);
        } else if (level === "log" || level === "info") {
          legacyCallback(args, null);
        }
      }
    };
  }
  out.clear = () => {
    if (runContext.isAborted || runContext.isFinished) return;
    runContext.clearLogs();
    if (typeof externalConsole?.clear === "function") {
      externalConsole.clear();
    }
    if (typeof legacyCallback === "function") {
      legacyCallback({ __clearQuickcommandRunResult: true }, null);
    }
  };
  return out;
}

function buildCompartmentContext({
  sandboxBase,
  baseQuickcommand,
  addVars,
  runContext,
  externalConsole,
  legacyCallback,
}) {
  const extraVars = { ...addVars };
  const userConsole = externalConsole || extraVars.console;
  delete extraVars.console;

  const mask = typeof extraVars.__qcMask === "function" ? extraVars.__qcMask : null;
  delete extraVars.__qcMask;
  const timers = wrapTimers(baseQuickcommand, runContext);
  const sandbox = {
    ...sandboxBase,
    ...extraVars,
    console: buildConsole(runContext, userConsole, legacyCallback, mask),
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
  };

  if (sandboxBase.child_process) {
    sandbox.child_process = wrapChildProcess(sandboxBase.child_process, runContext);
  }
  if (sandboxBase.fetch) {
    sandbox.fetch = wrapFetch(sandboxBase.fetch, runContext);
  }
  if (sandboxBase.axios) {
    sandbox.axios = wrapAxios(sandboxBase.axios, runContext);
  }

  const qcApi = wrapQuickcommandApi(baseQuickcommand, runContext, timers);
  if (extraVars.enterData) {
    qcApi.enterData = extraVars.enterData;
    qcApi.payload = extraVars.enterData.payload;
  }
  sandbox.quickcommand = qcApi;

  return sandbox;
}

function evaluateInCompartment(code, context) {
  const CompartmentCtor = globalThis.Compartment;
  if (typeof CompartmentCtor !== "function") {
    throw new Error("当前环境缺少 SES Compartment，无法执行脚本");
  }
  return new CompartmentCtor(context).evaluate(code);
}

function runSandboxCode({
  code,
  sandboxBase,
  baseQuickcommand,
  addVars = {},
  runContext,
  callback,
  awaitResult = false,
  onFinished,
}) {
  installGlobalErrorRouter();
  const isExternalCtx = !!runContext;
  const ctx = runContext;
  const safeError = (err) => typeof addVars.__qcMask === "function" ? addVars.__qcMask(err) : err;
  const emitCallbackError = (err) => {
    if (typeof callback === "function") {
      callback(null, formatError(err).display);
    }
  };
  ctx._emitSandboxError = (err) => {
    if (!ctx.isAborted && !ctx.isFinished) {
      emitCallbackError(err);
    }
  };

  const context = buildCompartmentContext({
    sandboxBase,
    baseQuickcommand,
    addVars,
    runContext: ctx,
    externalConsole: addVars.console,
    legacyCallback: callback,
  });

  const settleIfIdle = () => {
    if (ctx.isFinished || ctx.hasPendingWork()) return;
    ctx.finish();
    onFinished?.(ctx.getDetail());
  };

  if (!awaitResult) {
    pushActiveContext(ctx);
    let result;
    try {
      result = evaluateInCompartment(code, context);
    } catch (err) {
      err = safeError(err);
      ctx.recordError(err);
      emitCallbackError(err);
      ctx.finish({ status: "error", error: err });
      onFinished?.(ctx.getDetail());
      popActiveContext(ctx);
      return;
    }

    if (result && typeof result.then === "function") {
      ctx.trackPromise(
        result.then(
          () => {
            Promise.resolve().then(settleIfIdle);
          },
          (err) => {
            if (ctx.isAborted) return;
            err = safeError(err);
            ctx.recordError(err);
            emitCallbackError(err);
            ctx.finish({ status: "error", error: err });
            onFinished?.(ctx.getDetail());
          }
        )
      );
      popActiveContext(ctx);
      return;
    }

    popActiveContext(ctx);
    Promise.resolve().then(() => {
      if (isExternalCtx) settleIfIdle();
    });
    return;
  }

  return new Promise((resolve, reject) => {
    pushActiveContext(ctx);
    let result;
    try {
      result = evaluateInCompartment(code, context);
    } catch (err) {
      popActiveContext(ctx);
      err = safeError(err);
      ctx.recordError(err);
      ctx.finish({ status: "error", error: err });
      onFinished?.(ctx.getDetail());
      reject(liteError(err) || formatError(err).message);
      return;
    }
    popActiveContext(ctx);

    if (result && typeof result.then === "function") {
      result.then(
        (value) => {
          Promise.resolve().then(() => {
            if (!ctx.isFinished && !ctx.hasPendingWork()) {
              ctx.finish();
              onFinished?.(ctx.getDetail());
            }
          });
          resolve(value);
        },
        (err) => {
          err = safeError(err);
          ctx.recordError(err);
          ctx.finish({ status: "error", error: err });
          onFinished?.(ctx.getDetail());
          reject(liteError(err) || formatError(err).message);
        }
      );
      ctx.trackPromise(result);
      return;
    }

    Promise.resolve().then(() => {
      if (!ctx.isFinished && !ctx.hasPendingWork()) {
        ctx.finish();
        onFinished?.(ctx.getDetail());
      }
    });
    resolve(result);
  });
}

module.exports = {
  CONSOLE_LEVELS,
  runSandboxCode,
  installGlobalErrorRouter,
};
