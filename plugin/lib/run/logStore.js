const fs = require("fs");
const path = require("path");
const { getQuickcommandDataDir } = require("../files/paths");

const DEFAULT_MAX_RECORDS = 500;

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf8");
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(data), "utf8");
}

function toSummary(detail) {
  return {
    runId: detail.runId,
    code: detail.code || "",
    name: detail.name || detail.code || "未命名命令",
    program: detail.program || "quickcommand",
    trigger: detail.trigger || "manual",
    output: detail.output || "",
    status: detail.status || "success",
    startedAt: detail.startedAt || 0,
    finishedAt: detail.finishedAt ?? null,
    durationMs: detail.durationMs || 0,
    exitCode: detail.exitCode ?? null,
    signal: detail.signal ?? null,
    error: detail.error || "",
    logCount: Array.isArray(detail.logs) ? detail.logs.length : detail.logCount || 0,
    truncated: !!detail.truncated,
  };
}

function safeUnlink(filePath) {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {}
}

function createLogStore({
  getDir = () => getQuickcommandDataDir("logs"),
  maxRecords = DEFAULT_MAX_RECORDS,
} = {}) {
  const resolvePaths = () => {
    const dir = getDir();
    const detailsDir = path.join(dir, "details");
    if (!fs.existsSync(detailsDir)) {
      fs.mkdirSync(detailsDir, { recursive: true });
    }
    return {
      dir,
      detailsDir,
      indexFile: path.join(dir, "index.json"),
    };
  };

  const detailFilePath = (detailsDir, runId) => {
    const safeId = String(runId || "").replace(/[^a-zA-Z0-9_-]/g, "");
    return path.join(detailsDir, `${safeId}.json`);
  };

  const readIndex = () => {
    const { indexFile } = resolvePaths();
    const list = readJsonSafe(indexFile, []);
    return Array.isArray(list) ? list : [];
  };

  const writeIndex = (list) => {
    const { indexFile } = resolvePaths();
    writeJsonSafe(indexFile, list);
  };

  const save = (detail, onEvict) => {
    if (!detail?.runId) return null;
    const { detailsDir } = resolvePaths();
    const summary = toSummary(detail);
    try {
      writeJsonSafe(detailFilePath(detailsDir, detail.runId), detail);
      const current = readIndex().filter((item) => item.runId !== detail.runId);
      current.unshift(summary);
      current.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
      if (current.length > maxRecords) {
        const evicted = current.splice(maxRecords);
        evicted.forEach((item) => {
          safeUnlink(detailFilePath(detailsDir, item.runId));
          onEvict?.(item.runId);
        });
      }
      writeIndex(current);
    } catch {}
    return summary;
  };

  const matchFilter = (item, filter = {}) => {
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
        const haystack = [item.name, item.code, item.error, item.program]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(kw)) return false;
      }
    }
    return true;
  };

  const list = (filter = {}) => {
    const items = readIndex().filter((item) => matchFilter(item, filter));
    const offset = Math.max(0, Number(filter.offset) || 0);
    const limit = Number(filter.limit) > 0 ? Number(filter.limit) : items.length;
    return items.slice(offset, offset + limit);
  };

  const get = (runId) => {
    if (!runId) return null;
    const { detailsDir } = resolvePaths();
    return readJsonSafe(detailFilePath(detailsDir, runId), null);
  };

  const remove = (runId) => {
    if (!runId) return false;
    const { detailsDir } = resolvePaths();
    const listData = readIndex();
    const next = listData.filter((item) => item.runId !== runId);
    safeUnlink(detailFilePath(detailsDir, runId));
    if (next.length !== listData.length) {
      writeIndex(next);
      return true;
    }
    return false;
  };

  const clear = ({ code } = {}) => {
    const { detailsDir } = resolvePaths();
    const listData = readIndex();
    if (code) {
      const keep = [];
      listData.forEach((item) => {
        if (item.code === code) {
          safeUnlink(detailFilePath(detailsDir, item.runId));
        } else {
          keep.push(item);
        }
      });
      writeIndex(keep);
      return;
    }
    listData.forEach((item) => safeUnlink(detailFilePath(detailsDir, item.runId)));
    writeIndex([]);
  };

  const getStats = (items = readIndex()) => {
    const byStatus = {
      running: 0,
      success: 0,
      error: 0,
      aborted: 0,
      timeout: 0,
    };
    const byCode = {};
    items.forEach((item) => {
      if (item.status in byStatus) byStatus[item.status] += 1;
      if (item.code) {
        if (!byCode[item.code]) {
          byCode[item.code] = {
            count: 0,
            errorCount: 0,
            lastRunAt: 0,
            lastStatus: "",
          };
        }
        const stat = byCode[item.code];
        stat.count += 1;
        if (item.status === "error" || item.status === "timeout") {
          stat.errorCount += 1;
        }
        if ((item.startedAt || 0) >= stat.lastRunAt) {
          stat.lastRunAt = item.startedAt || 0;
          stat.lastStatus = item.status;
        }
      }
    });
    return {
      total: items.length,
      byStatus,
      byCode,
    };
  };

  return {
    save,
    list,
    get,
    remove,
    clear,
    getStats,
    getDir: () => resolvePaths().dir,
  };
}

module.exports = {
  DEFAULT_MAX_RECORDS,
  createLogStore,
  toSummary,
};
