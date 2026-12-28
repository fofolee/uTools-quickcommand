const { createRunContext } = require("./runContext");
const { createLogStore } = require("./logStore");

function createRunManager({ logStore = createLogStore() } = {}) {
  const activeRuns = new Map();
  const ephemeralRuns = new Map();
  const disabledCodes = new Set();
  const listeners = new Set();

  const isLogDisabled = (code) => !!code && disabledCodes.has(code);

  const setDisabledLogCodes = (codes = []) => {
    disabledCodes.clear();
    if (Array.isArray(codes)) {
      codes.forEach((code) => {
        if (code) disabledCodes.add(String(code));
      });
    }
  };

  const getDisabledLogCodes = () => [...disabledCodes];

  const emit = (event) => {
    listeners.forEach((listener) => {
      try {
        listener(event);
      } catch {}
    });
  };

  const startRun = (meta = {}) => {
    const skipLog = isLogDisabled(meta.code);
    let ctx = null;
    ctx = createRunContext(meta, {
      onLog: skipLog
        ? undefined
        : (runId, entry) => {
            emit({ type: "log", runId, entry });
          },
      onClear: skipLog
        ? undefined
        : (runId) => {
            emit({ type: "clear", runId });
          },
      onUpdate: skipLog
        ? undefined
        : (summary) => {
            emit({ type: "update", runId: summary.runId, summary });
          },
      onIdleCheck: () => {
        if (ctx && !ctx.isFinished && !ctx.hasPendingWork() && meta.autoFinishOnIdle) {
          ctx.finish();
        }
      },
      onFinish: (detail) => {
        if (skipLog) {
          ephemeralRuns.delete(detail.runId);
          emit({ type: "finish", runId: detail.runId, detail, ephemeral: true });
          return;
        }
        activeRuns.delete(detail.runId);
        logStore.save(detail);
        emit({ type: "finish", runId: detail.runId, detail });
      },
    });
    if (skipLog) {
      ephemeralRuns.set(ctx.runId, ctx);
    } else {
      activeRuns.set(ctx.runId, ctx);
      emit({ type: "start", runId: ctx.runId, summary: ctx.getSummary() });
    }
    return ctx;
  };

  const getActiveRun = (runId) => {
    return activeRuns.get(runId) || ephemeralRuns.get(runId) || null;
  };

  const stopRun = (runId, reason = "已手动终止", finalStatus = "aborted") => {
    const ctx = activeRuns.get(runId) || ephemeralRuns.get(runId);
    if (!ctx) return false;
    ctx.abort(reason, finalStatus);
    return true;
  };

  const stopAllRuns = (reason = "已批量终止") => {
    let count = 0;
    for (const ctx of [...activeRuns.values(), ...ephemeralRuns.values()]) {
      ctx.abort(reason, "aborted");
      count += 1;
    }
    return count;
  };

  const recordExternalLog = (meta = {}, entryInput = {}) => {
    if (isLogDisabled(meta.code)) return null;
    const ctx = createRunContext(
      {
        code: meta.code || "",
        name: meta.name || meta.code || "桌面组件",
        program: meta.program || "html",
        trigger: meta.trigger || "widget",
        output: meta.output || "widget",
      },
      {}
    );
    const entry = ctx.appendLog(entryInput);
    const isError = entry?.level === "error";
    const detail = ctx.finish({
      status: isError ? "error" : "success",
      error: isError ? entry.text : "",
    });
    logStore.save(detail);
    emit({ type: "finish", runId: detail.runId, detail });
    return detail;
  };

  const listActiveRuns = () => {
    return [...activeRuns.values()]
      .map((ctx) => ctx.getSummary())
      .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  };

  const matchActive = (item, filter = {}) => {
    if (filter.code && item.code !== filter.code) return false;
    if (filter.status && filter.status !== "all" && item.status !== filter.status) {
      return false;
    }
    if (filter.trigger) {
      if (Array.isArray(filter.trigger)) {
        if (filter.trigger.length && !filter.trigger.includes(item.trigger)) {
          return false;
        }
      } else if (filter.trigger !== "all" && item.trigger !== filter.trigger) {
        return false;
      }
    }
    if (filter.program && filter.program !== "all" && item.program !== filter.program) {
      return false;
    }
    if (filter.keyword) {
      const kw = String(filter.keyword).trim().toLowerCase();
      if (kw) {
        const text = [item.name, item.code, item.error, item.program]
          .join(" ")
          .toLowerCase();
        if (!text.includes(kw)) return false;
      }
    }
    return true;
  };

  const listRuns = (filter = {}) => {
    const active = listActiveRuns().filter((item) => matchActive(item, filter));
    const activeIds = new Set(active.map((item) => item.runId));
    const stored = logStore.list({ ...filter, offset: 0, limit: 0 }).filter((item) => {
      return !activeIds.has(item.runId);
    });
    const merged = [...active, ...stored].sort(
      (a, b) => (b.startedAt || 0) - (a.startedAt || 0)
    );
    const offset = Math.max(0, Number(filter.offset) || 0);
    const limit = Number(filter.limit) > 0 ? Number(filter.limit) : merged.length;
    return merged.slice(offset, offset + limit);
  };

  const getRunDetail = (runId) => {
    const active = activeRuns.get(runId);
    if (active) return active.getDetail();
    return logStore.get(runId);
  };

  const deleteRun = (runId) => {
    if (activeRuns.has(runId)) return false;
    const removed = logStore.remove(runId);
    if (removed) emit({ type: "remove", runId });
    return removed;
  };

  const clearRuns = (opts = {}) => {
    logStore.clear(opts);
    emit({ type: "clear-all", ...opts });
  };

  const getStats = () => {
    const stats = logStore.getStats();
    const activeCount = activeRuns.size;
    stats.byStatus.running = activeCount;
    stats.activeCount = activeCount;
    stats.total += activeCount;
    return stats;
  };

  const subscribe = (listener) => {
    if (typeof listener !== "function") return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return {
    startRun,
    getActiveRun,
    stopRun,
    stopAllRuns,
    isLogDisabled,
    setDisabledLogCodes,
    getDisabledLogCodes,
    recordExternalLog,
    listActiveRuns,
    listRuns,
    getRunDetail,
    deleteRun,
    clearRuns,
    getStats,
    getLogDir: () => logStore.getDir(),
    subscribe,
  };
}

module.exports = {
  createRunManager,
  createRunContext,
  createLogStore,
};
