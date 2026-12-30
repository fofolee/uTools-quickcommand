import { reactive } from "vue";
import { utoolsFull } from "js/utools.js";

const state = reactive({
  runs: [],
  activeCount: 0,
  stats: {
    total: 0,
    activeCount: 0,
    byStatus: {
      running: 0,
      success: 0,
      error: 0,
      aborted: 0,
      timeout: 0,
    },
    byCode: {},
  },
  selectedRunId: "",
  selectedDetail: null,
  disabledCodes: [],
  filter: {
    keyword: "",
    status: "all",
    trigger: [],
    code: "",
  },
});

let subscribed = false;
let refreshTimer = null;

function getManager() {
  return window.qcRunManager || null;
}

function scheduleRefresh() {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    refresh();
  }, 60);
}

function ensureSubscribed() {
  if (subscribed) return;
  const manager = getManager();
  if (!manager?.subscribe) return;
  subscribed = true;
  manager.subscribe((event) => {
    if (event.ephemeral) return;
    if (event.type === "log" && event.runId === state.selectedRunId && state.selectedDetail) {
      state.selectedDetail.logs.push(event.entry);
      state.selectedDetail.logCount = state.selectedDetail.logs.length;
      if (event.entry.level === "error" && !state.selectedDetail.error) {
        state.selectedDetail.error = event.entry.text.slice(0, 200);
      }
      return;
    }
    if (event.type === "clear" && event.runId === state.selectedRunId && state.selectedDetail) {
      state.selectedDetail.logs = [];
      state.selectedDetail.logCount = 0;
      return;
    }
    if (event.type === "finish" && event.runId === state.selectedRunId) {
      state.selectedDetail = event.detail || state.selectedDetail;
    }
    scheduleRefresh();
  });
}

function refresh() {
  const manager = getManager();
  if (!manager) return;
  ensureSubscribed();
  state.runs = manager.listRuns(state.filter);
  const stats = manager.getStats();
  state.stats = stats;
  state.activeCount = stats.activeCount || 0;
  if (typeof manager.getDisabledLogCodes === "function") {
    state.disabledCodes = manager.getDisabledLogCodes();
  }

  if (state.selectedRunId) {
    const stillExists = state.runs.some((item) => item.runId === state.selectedRunId);
    if (stillExists) {
      state.selectedDetail = manager.getRunDetail(state.selectedRunId);
    } else if (state.runs.length) {
      state.selectedRunId = state.runs[0].runId;
      state.selectedDetail = manager.getRunDetail(state.selectedRunId);
    } else {
      state.selectedRunId = "";
      state.selectedDetail = null;
    }
  } else if (state.runs.length) {
    state.selectedRunId = state.runs[0].runId;
    state.selectedDetail = manager.getRunDetail(state.selectedRunId);
  }
}

function selectRun(runId) {
  const manager = getManager();
  state.selectedRunId = runId || "";
  state.selectedDetail = manager && runId ? manager.getRunDetail(runId) : null;
}

function setFilter(patch = {}) {
  Object.assign(state.filter, patch);
  refresh();
}

function resetFilter() {
  state.filter.keyword = "";
  state.filter.status = "all";
  state.filter.trigger = [];
  state.filter.code = "";
  refresh();
}

function isCommandLogDisabled(code) {
  if (!code) return false;
  return state.disabledCodes.includes(code);
}

function setCommandLogDisabled(root, code, disabled) {
  if (!root?.nativeProfile || !code) return false;
  const current = Array.isArray(root.nativeProfile.disabledLogCodes)
    ? root.nativeProfile.disabledLogCodes.filter(Boolean)
    : [];
  const nextSet = new Set(current);
  if (disabled) nextSet.add(code);
  else nextSet.delete(code);
  const next = [...nextSet];
  root.nativeProfile.disabledLogCodes = next;
  root.saveProfile?.();
  getManager()?.setDisabledLogCodes?.(next);
  state.disabledCodes = next;
  return true;
}

function stopRun(runId, reason = "已从日志中心请求停止") {
  const manager = getManager();
  if (!manager || !runId) return false;
  const ok = manager.stopRun(runId, reason);
  if (ok) refresh();
  return ok;
}

function deleteRun(runId) {
  const manager = getManager();
  if (!manager || !runId) return false;
  const ok = manager.deleteRun(runId);
  if (ok) {
    if (state.selectedRunId === runId) {
      state.selectedRunId = "";
      state.selectedDetail = null;
    }
    refresh();
  }
  return ok;
}

function clearRuns(opts = {}) {
  const manager = getManager();
  if (!manager) return;
  manager.clearRuns(opts);
  state.selectedRunId = "";
  state.selectedDetail = null;
  refresh();
}

function openLogDir() {
  const manager = getManager();
  const dir = manager?.getLogDir?.();
  if (!dir) return;
  utoolsFull.shellOpenPath?.(dir);
}

export function buildDiagnosePrompt(detail) {
  if (!detail) return "";
  const tailLogs = (detail.logs || [])
    .slice(-30)
    .map((item) => `[${item.level}/${item.stream}] ${item.text}`)
    .join("\n");
  const lines = [
    `请帮我排查以下快捷命令的运行问题：`,
    `- 命令名称：${detail.name}（code: ${detail.code || "未保存"}）`,
    `- 执行环境：${detail.program}`,
    `- 触发来源：${detail.trigger}`,
    `- 状态：${detail.status}${detail.exitCode !== null && detail.exitCode !== undefined ? `（退出码 ${detail.exitCode}）` : ""}`,
    `- 耗时：${detail.durationMs || 0} ms`,
  ];
  if (detail.error) lines.push(`- 错误信息：${detail.error}`);
  if (detail.errorStack) lines.push(`\n错误堆栈：\n\`\`\`\n${detail.errorStack}\n\`\`\``);
  if (tailLogs) lines.push(`\n最近日志：\n\`\`\`\n${tailLogs}\n\`\`\``);
  lines.push("\n请分析可能的原因，并给出具体的修改建议。");
  return lines.join("\n");
}

export function useRunLogStore() {
  ensureSubscribed();
  return {
    state,
    refresh,
    selectRun,
    setFilter,
    resetFilter,
    stopRun,
    deleteRun,
    clearRuns,
    openLogDir,
    isCommandLogDisabled,
    setCommandLogDisabled,
  };
}
