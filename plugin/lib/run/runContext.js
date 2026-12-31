const activity = require("./asyncActivity");
const {
  MAX_LOG_ENTRIES,
  MAX_LOG_BYTES,
  formatError,
  normalizeLogEntry,
  formatInputPreview,
} = require("./format");
const { killProcessTree } = require("./processKill");

function generateRunId() {
  return `run_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
}

function cloneEntry(entry) {
  return {
    ts: entry.ts,
    level: entry.level,
    stream: entry.stream,
    text: entry.text,
  };
}

function createRunContext(meta = {}, callbacks = {}) {
  const startedAt = Number.isFinite(meta.startedAt) ? meta.startedAt : Date.now();
  const runId = meta.runId || generateRunId();
  const code = meta.code || "";
  const name = meta.name || code || "未命名命令";
  const program = meta.program || "quickcommand";
  const trigger = meta.trigger || "manual";
  const output = meta.output || "";
  const inputPreview = formatInputPreview(meta.inputPreview ?? meta.input);

  const controller = new AbortController();
  const pids = new Map();
  const timers = new Map();
  const pendingAsync = new Set();
  const disposers = new Set();

  let status = "running";
  let finishedAt = null;
  let durationMs = 0;
  let exitCode = null;
  let signal = null;
  let error = "";
  let errorStack = "";
  let logs = [];
  let logBytes = 0;
  let truncated = false;
  let finished = false;
  let idleFinish = null;
  let resumed = false;
  const idleWaiters = new Set();
  const notifyWaiters = () => {
    for (const check of idleWaiters) check();
  };
  // Let chained Promise callbacks register further work before the caller
  // finalizes its result. The caller retains its deadline until this resolves.
  const waitForIdle = () => new Promise((resolve, reject) => {
    let scheduled = false;
    const check = () => {
      if (scheduled || (!finished && hasPendingWork())) return;
      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        if (!finished && hasPendingWork()) return;
        idleWaiters.delete(check);
        if (controller.signal.aborted) reject(controller.signal.reason);
        else if (error) reject(new Error(error));
        else resolve();
      }, 0);
    };
    idleWaiters.add(check);
    check();
  });
  let lastErrorText = "";

  const notifyUpdate = () => {
    activity.outside(() => callbacks.onUpdate?.(getSummary()));
  };

  const notifyIdleCheck = () => {
    callbacks.onIdleCheck?.();
  };

  // Native callbacks (fs, sockets, etc.) can arrive after an idle snapshot.
  // Only cancellation is terminal. Keep the original runId for subsequent work.
  const resume = () => {
    if (!finished || controller.signal.aborted) return;
    finished = false;
    resumed = true;
    status = "running";
    finishedAt = null;
    activity.outside(() => callbacks.onResume?.(getSummary()));
    scheduleIdleCheck();
  };

  const appendLog = (entryInput, { force = false } = {}) => {
    if (finished && !force) return null;
    const entry = normalizeLogEntry(entryInput);
    if (entry.level === "error") {
      lastErrorText = entry.text;
    }
    const entryBytes = Buffer.byteLength(entry.text, "utf8");
    if (logs.length >= MAX_LOG_ENTRIES || logBytes + entryBytes > MAX_LOG_BYTES) {
      truncated = true;
      if (logs.length < MAX_LOG_ENTRIES && logBytes < MAX_LOG_BYTES) {
        const remain = Math.max(0, MAX_LOG_BYTES - logBytes);
        if (remain > 64) {
          const clipped = {
            ...entry,
            text:
              entry.text.slice(0, Math.floor(remain / 2)) +
              "\n... (日志总大小达到上限，后续内容已截断)",
          };
          logs.push(clipped);
          logBytes = MAX_LOG_BYTES;
          activity.outside(() => callbacks.onLog?.(runId, clipped));
          return clipped;
        }
      }
      return null;
    }
    logs.push(entry);
    logBytes += entryBytes;
    activity.outside(() => callbacks.onLog?.(runId, entry));
    return entry;
  };

  const clearLogs = () => {
    if (finished) return;
    logs = [];
    logBytes = 0;
    truncated = false;
    activity.outside(() => callbacks.onClear?.(runId));
    notifyUpdate();
  };

  const recordError = (err) => {
    if (finished) return null;
    const formatted = formatError(err);
    if (!error) error = formatted.message;
    if (!errorStack && formatted.stack) errorStack = formatted.stack;
    return appendLog({
      level: "error",
      stream: "stderr",
      text: formatted.display,
    });
  };

  const trackPid = (pid, terminate) => {
    if (!Number.isInteger(pid) || pid <= 0) return;
    resume();
    const stop = terminate || (() => killProcessTree(pid));
    if (controller.signal.aborted) {
      stop();
      return;
    }
    if (!pids.has(pid) || terminate) pids.set(pid, stop);
  };

  const scheduleIdleCheck = () => {
    if (finished || hasPendingWork()) return;
    Promise.resolve().then(() => {
      if (finished || hasPendingWork()) return;
      activity.outside(notifyWaiters);
      if (activity.deferLog(context, scheduleIdleCheck)) return;
      if (idleFinish || resumed) finish(idleFinish || {});
      else notifyIdleCheck();
    });
  };

  const untrackPid = (pid) => {
    if (!pids.delete(pid)) return;
    scheduleIdleCheck();
  };

  const trackTimer = (id, clearFn) => {
    if (id === undefined || id === null) return id;
    resume();
    if (controller.signal.aborted) {
      try {
        clearFn?.(id);
      } catch {}
      return id;
    }
    timers.set(id, clearFn);
    return id;
  };

  const untrackTimer = (id) => {
    if (!timers.delete(id)) return;
    scheduleIdleCheck();
  };

  const trackPromise = (promise) => {
    if (!promise || typeof promise.then !== "function") return promise;
    resume();
    if (controller.signal.aborted) return promise;
    pendingAsync.add(promise);
    const onSettle = () => {
      pendingAsync.delete(promise);
      scheduleIdleCheck();
    };
    promise.then(onSettle, onSettle);
    return promise;
  };

  const trackDisposer = (fn) => {
    if (typeof fn !== "function") return () => {};
    if (finished) {
      try {
        fn();
      } catch {}
      return () => {};
    }
    disposers.add(fn);
    return () => disposers.delete(fn);
  };

  const hasPendingWork = () => {
    return pids.size > 0 || timers.size > 0 || pendingAsync.size > 0;
  };

  const stopResources = () => {
    for (const [id, clearFn] of [...timers.entries()]) {
      timers.delete(id);
      try {
        clearFn?.(id);
      } catch {}
    }
    for (const stop of pids.values()) {
      try { stop(); } catch {}
    }
    pids.clear();
  };

  const notifyDisposers = (reason) => {
    for (const fn of [...disposers.values()]) {
      disposers.delete(fn);
      try {
        fn(reason);
      } catch {}
    }
  };

  const finalize = ({
    status: nextStatus,
    exitCode: nextExitCode,
    signal: nextSignal,
    error: nextError,
  } = {}) => {
    if (finished) return false;
    finished = true;
    finishedAt = Date.now();
    durationMs = Math.max(0, finishedAt - startedAt);
    if (nextExitCode !== undefined) exitCode = nextExitCode;
    if (nextSignal !== undefined) signal = nextSignal;
    if (nextError !== undefined && nextError !== null && nextError !== "") {
      const formatted = formatError(nextError);
      error = formatted.message;
      if (formatted.stack) errorStack = formatted.stack;
    }
    if (nextStatus) {
      status = nextStatus;
    } else if (error || (exitCode !== null && exitCode !== 0)) {
      status = "error";
    } else {
      status = "success";
    }
    return true;
  };

  // Completion of the entry script need not mean completion of its timers or children.
  const finishWhenIdle = (opts = {}) => {
    if (finished) return;
    idleFinish = opts;
    scheduleIdleCheck();
  };

  const finish = (opts = {}) => {
    idleFinish = null;
    if (!finalize(opts)) return getDetail();
    notifyDisposers();
    const detail = getDetail();
    notifyWaiters();
    activity.outside(() => callbacks.onFinish?.(detail));
    return detail;
  };

  const abort = (reason = "已手动终止", finalStatus = "aborted") => {
    if (finished) return getDetail();
    const message = String(reason || "已手动终止");
    const statusToSet = finalStatus === "timeout" ? "timeout" : "aborted";
    appendLog({
      level: "system",
      stream: "system",
      text: message,
    });
    finalize({
      status: statusToSet,
      error: statusToSet === "timeout" ? message : error || message,
    });
    try {
      controller.abort(new Error(message));
    } catch {}
    stopResources();
    notifyDisposers(message);
    const detail = getDetail();
    notifyWaiters();
    activity.outside(() => callbacks.onFinish?.(detail));
    return detail;
  };

  const getSummary = () => ({
    runId,
    code,
    name,
    program,
    trigger,
    output,
    status,
    startedAt,
    finishedAt,
    durationMs: finished ? durationMs : Math.max(0, Date.now() - startedAt),
    exitCode,
    signal,
    error: error || (status === "error" ? lastErrorText.slice(0, 200) : ""),
    logCount: logs.length,
    truncated,
  });

  const getDetail = () => ({
    ...getSummary(),
    inputPreview,
    errorStack,
    logs: logs.map(cloneEntry),
  });

  const context = {
    runId,
    code,
    name,
    program,
    trigger,
    output,
    signal: controller.signal,
    get status() {
      return status;
    },
    get isFinished() {
      return finished;
    },
    get isAborted() {
      return controller.signal.aborted;
    },
    appendLog,
    clearLogs,
    recordError,
    trackPid,
    untrackPid,
    trackTimer,
    untrackTimer,
    trackPromise,
    trackDisposer,
    hasPendingWork,
    waitForIdle,
    // abort 后 waitForIdle 会立即拒绝，组件销毁前仍需等待进程关闭及临时文件清理。
    drainTasks: () => Promise.allSettled([...pendingAsync]),
    get activePids() { return [...pids.keys()]; },
    managedCompletion: !!meta.managedCompletion,
    resume,
    finishWhenIdle,
    finish,
    abort,
    getSummary,
    getDetail,
  };
  return context;
}

module.exports = {
  generateRunId,
  createRunContext,
};
