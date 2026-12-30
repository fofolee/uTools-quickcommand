const { DIALOG_APIS } = require("../quickcommand/profile");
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

const customPromise = Symbol.for("nodejs.util.promisify.custom");

function checkStopped(ctx) {
  if (ctx.isAborted) throw ctx.signal.reason || new Error("已停止");
}

// Node publishes child_process before a PID exists. Observe it on the next
// microtask, scoped to the originating script, including third-party helpers.
let nativeScope;
const observed = new WeakSet();
function observeNativeChildren(load) {
  if (!load || nativeScope) return;
  try {
    const { AsyncLocalStorage } = load("async_hooks");
    const channel = load("diagnostics_channel").channel("child_process");
    const scope = new AsyncLocalStorage();
    channel.subscribe(({ process: child }) => {
      const owner = scope.getStore();
      if (!owner) return;
      scope.exit(() => queueMicrotask(() => trackChild(child, owner)));
    });
    nativeScope = scope;
  } catch {
    // Older runtimes still use the direct child_process wrappers.
  }
}

function trackChild(child, ctx) {
  if (!Number.isInteger(child?.pid) || observed.has(child)) return child;
  observed.add(child);
  ctx.trackPid(child.pid);
  if (ctx.isAborted) return child;
  ctx.appendLog({ level: "system", stream: "system", text: "子进程已启动 · PID " + child.pid });
  const cleanup = () => ctx.untrackPid(child.pid);
  // Release the PID at exit, but collect stdout/stderr through close.
  ctx.trackPromise(new Promise((resolve) => child.once("close", resolve)));
  child.once("close", (code, signal) => {
    cleanup();
    ctx.appendLog({
      level: "system", stream: "system",
      text: "子进程已退出 · PID " + child.pid + (signal ? " · " + signal : " · 退出码 " + code),
    });
  });
  child.once("exit", cleanup);
  child.once("error", cleanup);
  return child;
}

function wrapChildProcess(rawChildProcess, runContext) {
  const wrapped = Object.assign({}, rawChildProcess);
  for (const method of ["spawn", "exec", "execFile", "fork"]) {
    if (typeof rawChildProcess[method] === "function") {
      const original = rawChildProcess[method];
      wrapped[method] = (...args) => {
        checkStopped(runContext);
        if ((method === "exec" || method === "execFile") && typeof args.at(-1) === "function") {
          const callback = args.pop();
          args.push(function (...values) {
            if (!runContext.isAborted) return callback.apply(this, values);
          });
        }
        return trackChild(original(...args), runContext);
      };
      if (original[customPromise]) {
        wrapped[method][customPromise] = (...args) => {
          checkStopped(runContext);
          const task = original[customPromise](...args);
          trackChild(task.child, runContext);
          return runContext.trackPromise(task);
        };
      }
    }
  }
  return wrapped;
}

function wrapFetch(rawFetch, runContext) {
  if (typeof rawFetch !== "function" || !runContext) return rawFetch;
  return (input, init) => {
    checkStopped(runContext);
    const nextInit =
      init && typeof init === "object" ? { ...init } : {};
    if (!nextInit.signal) {
      nextInit.signal = runContext.signal;
    }
    // fetch settles at headers. Keep body consumption alive independently.
    const observe = (target, names, next) => {
      for (const name of names) {
        const original = target?.[name];
        if (typeof original !== "function") continue;
        target[name] = function (...args) {
          const result = original.apply(this, args);
          return next ? next(result) : runContext.trackPromise(result);
        };
      }
      return target;
    };
    const body = (response) => {
      observe(response, ["text", "json", "blob", "formData", "arrayBuffer", "bytes"]);
      observe(response, ["clone"], body);
      observe(response?.body, ["getReader"], (reader) => observe(reader, ["read"]));
      observe(response?.body, ["pipeTo"]);
      return response;
    };
    const promise = rawFetch(input, nextInit).then(body);
    return runContext.trackPromise(promise);
  };
}

function wrapAxios(rawAxios, runContext) {
  if (typeof rawAxios !== "function" || !runContext) return rawAxios;
  const attachSignal = (config) => {
    checkStopped(runContext);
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

function wrapTimers(ctx, host = globalThis, timeouts = host, mask) {
  const wrap = (repeat, source, schedule, cancel) => {
    const pending = new Map();
    const clear = (id) => {
      const token = pending.get(id);
      if (!token) return;
      pending.delete(id);
      ctx.untrackTimer(token);
      cancel.call(source, id);
    };
    const start = (callback, ms, ...args) => {
      if (ctx.isAborted) return null;
      // PID, DOM and Node handles have separate namespaces.
      const token = {};
      const report = (err) => {
        if (mask) err=mask(err);
        ctx.recordError(err);
        ctx._emitSandboxError?.(err);
      };
      const invoke = () => {
        if (ctx.isAborted || pending.get(id) !== token) return;
        if (!repeat) pending.delete(id);
        pushActiveContext(ctx);
        try {
          const result = callback(...args);
          if (result?.then) ctx.trackPromise(Promise.resolve(result).catch(report));
        } catch (err) {
          report(err);
        } finally {
          popActiveContext(ctx);
          if (!repeat) ctx.untrackTimer(token);
        }
      };
      // A timer's sleep process is implementation detail. Restore the run
      // scope for user code so its own processes are still observed.
      const fire = () => nativeScope ? nativeScope.run(ctx, invoke) : invoke();
      const create = () => schedule.call(source, fire, ms);
      const id = nativeScope ? nativeScope.exit(create) : create();
      pending.set(id, token);
      ctx.trackTimer(token, () => clear(id));
      return id;
    };
    return { start, clear };
  };
  const once = wrap(false, timeouts, timeouts.setTimeout, timeouts.clearTimeout);
  const repeated = wrap(true, host, host.setInterval, host.clearInterval);
  return {
    setTimeout: once.start,
    clearTimeout: once.clear,
    setInterval: repeated.start,
    clearInterval: repeated.clear,
  };
}

function nodeTimers(raw, promises, ctx) {
  const tracked = { ...raw, ...wrapTimers(ctx, raw), promises };
  tracked.setTimeout[customPromise] = promises.setTimeout;
  tracked.setImmediate = (fn, ...args) => {
    checkStopped(ctx);
    const id = raw.setImmediate(() => {
      try {
        if (!ctx.isAborted) ctx.trackPromise(fn(...args));
      } catch (err) {
        ctx.recordError(err);
        ctx._emitSandboxError?.(err);
      } finally {
        ctx.untrackTimer(id);
      }
    });
    return ctx.trackTimer(id, raw.clearImmediate);
  };
  tracked.clearImmediate = (id) => {
    ctx.untrackTimer(id);
    raw.clearImmediate(id);
  };
  tracked.setImmediate[customPromise] = promises.setImmediate;
  return tracked;
}

function promiseTimers(raw, ctx) {
  const api = { ...raw };
  const options = (opts) => {
    checkStopped(ctx);
    const signal = opts?.signal;
    if (signal && typeof AbortSignal.any !== "function") return opts;
    return { ...opts, signal: signal ? AbortSignal.any([signal, ctx.signal]) : ctx.signal };
  };
  api.setTimeout = (ms, value, opts) => ctx.trackPromise(raw.setTimeout(ms, value, options(opts)));
  api.setImmediate = (value, opts) => ctx.trackPromise(raw.setImmediate(value, options(opts)));
  api.setInterval = (ms, value, opts) => {
    const iterator = raw.setInterval(ms, value, options(opts));
    const next = iterator.next.bind(iterator);
    iterator.next = (...args) => ctx.trackPromise(next(...args));
    return iterator;
  };
  if (raw.scheduler) api.scheduler = {
    wait: (ms, opts) => api.setTimeout(ms, undefined, opts),
    yield: () => api.setImmediate(),
  };
  return api;
}

function wrapQuickcommandApi(baseQuickcommand, runContext, timers) {
  const cloned =
    typeof window !== "undefined" && window.lodashM?.cloneDeep
      ? window.lodashM.cloneDeep(baseQuickcommand)
      : { ...baseQuickcommand };

  // Old scripts often open the next dialog without returning its Promise.
  for (const name of DIALOG_APIS) {
    const show = cloned[name];
    if (typeof show === "function") {
      cloned[name] = (...args) => {
        checkStopped(runContext);
        const dialog = show.apply(cloned, args);
        return runContext.trackPromise(dialog.then((value) => {
          checkStopped(runContext);
          return value;
        }));
      };
    }
  }
  cloned.signal = runContext.signal;
  cloned.setTimeout = timers.setTimeout;
  cloned.clearTimeout = timers.clearTimeout;
  cloned.asyncSleep = (ms) => runContext.trackPromise(new Promise((resolve, reject) => {
    checkStopped(runContext);
    const handle = timers.setTimeout(() => {
      release();
      resolve();
    }, ms);
    const release = runContext.trackDisposer(() => {
      timers.clearTimeout(handle);
      reject(runContext.signal.reason || new Error("已停止"));
    });
  }));

  if (typeof baseQuickcommand.runCode === "function") {
    cloned.runCode = (code, options = {}) => {
      checkStopped(runContext);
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
      if (runContext.isAborted) return;
      runContext.resume();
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
    if (runContext.isAborted) return;
    runContext.resume();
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

// A native event may already be queued at cancellation time. Guard the host
// side effects as well as stopping tracked timers and children.
function guardActions(api, names, ctx) {
  for (const name of names) {
    const fn = api[name];
    if (typeof fn === "function") {
      api[name] = function (...args) {
        if (!ctx.isAborted) return fn.apply(this, args);
      };
    }
  }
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
  const timers = wrapTimers(
    runContext,
    globalThis,
    baseQuickcommand.setTimeout && baseQuickcommand.clearTimeout ? baseQuickcommand : globalThis,
    mask
  );
  const sandbox = {
    ...sandboxBase,
    ...extraVars,
    console: buildConsole(runContext, userConsole, legacyCallback, mask),
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
  };

  guardActions(sandbox, ["open", "locate", "visit", "system", "message", "keyTap", "copyTo", "send"], runContext);
  if (sandbox.utools) {
    sandbox.utools = { ...sandbox.utools };
    guardActions(sandbox.utools, Object.keys(sandbox.utools).filter((key) =>
      /^(copy|simulate|shellOpen|shellShow|hideMainWindow|showMainWindow|outPlugin|showNotification|redirect)/.test(key)
    ), runContext);
    if (Object.isFrozen(sandboxBase.utools)) Object.freeze(sandbox.utools);
  }

  if (sandboxBase.child_process) {
    sandbox.child_process = wrapChildProcess(sandboxBase.child_process, runContext);
  }
  if (sandboxBase.require) {
    let nativeTimers, nativePromises;
    // Preserve require.resolve/cache and never modify Node's shared module.
    sandbox.require = new Proxy(sandboxBase.require, {
      apply(target, receiver, args) {
        const id = typeof args[0] === "string" ? args[0].replace(/^node:/, "") : "";
        if (id === "child_process" && sandbox.child_process) return sandbox.child_process;
        if (id === "timers" || id === "timers/promises") {
          nativePromises ||= promiseTimers(target("timers/promises"), runContext);
          if (id === "timers/promises") return nativePromises;
          return nativeTimers ||= nodeTimers(target("timers"), nativePromises, runContext);
        }
        return Reflect.apply(target, receiver, args);
      },
    });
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

  observeNativeChildren(sandboxBase.require);
  const evaluate = () => evaluateInCompartment(code, context);
  const execute = () => nativeScope && sandboxBase.require
    ? nativeScope.run(ctx, evaluate)
    : evaluate();
  const finishError = (err) => {
    const opts = { status: "error", error: err };
    if (ctx.hasPendingWork()) ctx.finishWhenIdle(opts);
    else ctx.finish(opts);
  };
  const settleIfIdle = () => {
    if (ctx.isFinished || ctx.hasPendingWork()) return;
    ctx.finish();
    onFinished?.(ctx.getDetail());
  };

  if (!awaitResult) {
    pushActiveContext(ctx);
    let result;
    try {
      result = execute();
    } catch (err) {
      err = safeError(err);
      ctx.recordError(err);
      emitCallbackError(err);
      finishError(err);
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
            finishError(err);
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

  // Expression substitutions use the synchronous result directly. Only scripts
  // which actually return a Promise should expose a Promise to the caller.
  const fail = (err) => {
    err = safeError(err);
    ctx.recordError(err);
    finishError(err);
    onFinished?.(ctx.getDetail());
    throw liteError(err) || formatError(err).message;
  };
  pushActiveContext(ctx);
  let result;
  try {
    result = execute();
  } catch (err) {
    return fail(err);
  } finally {
    popActiveContext(ctx);
  }
  if (result && typeof result.then === "function") {
    return ctx.trackPromise(Promise.resolve(result).catch(fail)).then((value) => {
      if (!ctx.managedCompletion) ctx.finishWhenIdle();
      return value;
    });
  }
  if (!ctx.managedCompletion) ctx.finishWhenIdle();
  return result;
}

module.exports = {
  CONSOLE_LEVELS,
  runSandboxCode,
  installGlobalErrorRouter,
};
