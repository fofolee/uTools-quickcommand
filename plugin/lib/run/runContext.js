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
  const pids = new Set();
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
  let lastErrorText = "";

  const notifyUpdate = () => {
    callbacks.onUpdate?.(getSummary());
  };

  const notifyIdleCheck = () => {
    callbacks.onIdleCheck?.();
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
          callbacks.onLog?.(runId, clipped);
          return clipped;
        }
      }
      return null;
    }
    logs.push(entry);
    logBytes += entryBytes;
    callbacks.onLog?.(runId, entry);
    return entry;
  };

  const clearLogs = () => {
    if (finished) return;
    logs = [];
    logBytes = 0;
    truncated = false;
    callbacks.onClear?.(runId);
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

  const trackPid = (pid) => {
    if (!Number.isInteger(pid) || pid <= 0) return;
    if (finished) {
      killProcessTree(pid);
      return;
    }
    pids.add(pid);
  };

  const scheduleIdleCheck = () => {
    if (finished || hasPendingWork()) return;
    Promise.resolve().then(() => {
      if (!finished && !hasPendingWork()) notifyIdleCheck();
    });
  };

  const untrackPid = (pid) => {
    if (!pids.delete(pid)) return;
    scheduleIdleCheck();
  };

  const trackTimer = (id, clearFn) => {
    if (id === undefined || id === null) return id;
    if (finished) {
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

  const cleanupResources = ({ killPids = false, reason } = {}) => {
    for (const [id, clearFn] of [...timers.entries()]) {
      timers.delete(id);
      try {
        clearFn?.(id);
      } catch {}
    }
    for (const fn of [...disposers.values()]) {
      disposers.delete(fn);
      try {
        fn(reason);
      } catch {}
    }
    if (killPids && pids.size > 0) {
      const targetPids = [...pids];
      pids.clear();
      return Promise.all(targetPids.map((pid) => killProcessTree(pid)));
    }
    pids.clear();
    return Promise.resolve();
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

  const finish = (opts = {}) => {
    if (!finalize(opts)) return getDetail();
    cleanupResources({ killPids: false });
    const detail = getDetail();
    callbacks.onFinish?.(detail);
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
    cleanupResources({ killPids: true, reason: message });
    const detail = getDetail();
    callbacks.onFinish?.(detail);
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

  return {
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
    finish,
    abort,
    getSummary,
    getDetail,
  };
}

module.exports = {
  generateRunId,
  createRunContext,
};
