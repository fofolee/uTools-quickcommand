const { ipcRenderer } = require("electron");
const { createWidgetSession } = require("./session");
const {
  widgetComposer,
  WIDGET_BLOCKED_APIS,
  omitQuickcommandApis,
} = require("../quickcommand/profile");

// 先加载 quickcommand（内部复用宿主 db / 平台能力），随后将全局 utools 替换为精简版以防泄漏特权 API。
window.lodashM = require("../shared/lodashMini");
const safeUtools = require("../host/utoolsLite")();
const rawQuickcommand = require("../quickcommand");

const widgetQuickcommand = omitQuickcommandApis(
  {
    ...rawQuickcommand,
    showMessageBox(message) {
      safeUtools.showNotification?.(String(message));
    },
  },
  WIDGET_BLOCKED_APIS,
  (value) => window.lodashM.cloneDeep(value)
);

window.utools = safeUtools;

const baseStyle = `<style>
::-webkit-scrollbar { width: 5px; height: 5px; }
::-webkit-scrollbar-thumb { border-radius: 10px; background: rgba(160, 160, 160, 0.45); }
::-webkit-scrollbar-track { background: transparent; }
html, body { margin: 0; padding: 0; background: transparent; }
</style>`;

const MAX_LOGS = 200;
let parentId = null;
let state = null;
let currentFrame = null;
let session = null;
let closing = false;
let generation = 0;
let dragOffset = null;
let resizing = false;
let logOpen = false;
let logs = [];
let errorCount = 0;

const el = (id) => document.getElementById(id);
const send = (action, value) => {
  if (parentId != null) ipcRenderer.sendTo(parentId, "qc-widget", action, value);
};

function formatArg(value) {
  if (value instanceof Error) return value.stack || value.message || String(value);
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function nowTime() {
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function renderLogs() {
  const countEl = el("log-count");
  const dotEl = el("error-dot");
  if (countEl) {
    countEl.hidden = errorCount === 0;
    countEl.textContent = errorCount > 99 ? "99+" : String(errorCount);
  }
  if (dotEl) dotEl.hidden = errorCount === 0;
  document.body.classList.toggle("has-errors", errorCount > 0);
  if (!logOpen) return;

  const list = el("log-list");
  if (!list) return;
  if (!logs.length) {
    const empty = document.createElement("div");
    empty.className = "log-empty";
    empty.textContent = "暂无日志或报错";
    list.replaceChildren(empty);
    return;
  }
  const nodes = logs.map((entry) => {
    const row = document.createElement("div");
    row.className = `log-item ${entry.level}`;
    const time = document.createElement("span");
    time.className = "log-time";
    time.textContent = entry.time;
    row.append(time, `[${entry.level}] ${entry.text}`);
    return row;
  });
  list.replaceChildren(...nodes);
  list.scrollTop = list.scrollHeight;
}

function pushLog(level, args) {
  const text = args.map(formatArg).join(" ");
  if (level === "error") {
    errorCount += 1;
    send("log", { level, text, ts: Date.now() });
  }
  logs.push({ time: nowTime(), level, text });
  if (logs.length > MAX_LOGS) logs.shift();
  renderLogs();
}

function clearLogs() {
  logs = [];
  errorCount = 0;
  renderLogs();
}

function setLogOpen(open) {
  logOpen = !!open;
  el("log-panel").hidden = !logOpen;
  document.body.classList.toggle("log-open", logOpen);
  if (logOpen) renderLogs();
}

function createContext(quickcommand) {
  const emit = (level) => (...args) => {
    try {
      (console[level] || console.log)("[widget]", ...args);
    } catch {}
    pushLog(level, args);
  };
  return {
    quickcommand,
    quickcomposer: widgetComposer(require('../quickcomposer/system/os')),
    utools: window.lodashM.cloneDeep(safeUtools),
    parent: undefined,
    console: {
      log: emit("log"),
      info: emit("info"),
      warn: emit("warn"),
      error: emit("error"),
      debug: emit("debug"),
      clear: clearLogs,
    },
    onerror: (message, source, line, col, err) => {
      emit("error")(err || message);
    },
  };
}

function applyThemeToFrame() {
  const doc = currentFrame?.contentDocument;
  if (!doc?.body || !state) return;
  if (!state.transparent) {
    doc.body.style.color = state.dark ? "#f4f6fb" : "";
  }
}

async function renderHtml(html) {
  const request = ++generation;
  if (session) {
    const drained = session.dispose();
    currentFrame?.remove();
    let timeout;
    await Promise.race([drained, new Promise(resolve => {
      timeout = setTimeout(resolve, 2500);
    })]);
    clearTimeout(timeout);
    if (closing || request !== generation) return;
  }
  session = createWidgetSession(
    window.lodashM.cloneDeep(widgetQuickcommand), state,
    (message) => pushLog("error", [message])
  );
  clearLogs();
  const stage = el("stage");
  const frame = document.createElement("iframe");
  frame.sandbox = "allow-scripts allow-forms";
  frame.title = state?.title || "桌面组件";
  stage.replaceChildren(frame);
  currentFrame = frame;

  try {
    const win = frame.contentWindow;
    if (!frame.contentDocument || !win) {
      pushLog("warn", ["当前环境限制跨窗口访问，无法注入插件 API 与捕获内部日志"]);
      frame.srcdoc = baseStyle + html;
      return;
    }
    Object.assign(win, createContext(session.quickcommand));
    win.addEventListener("unhandledrejection", (event) => {
      const reason = event?.reason;
      try {
        console.error("[widget unhandledrejection]", reason);
      } catch {}
      pushLog("error", [reason || "未捕获的 Promise 异常"]);
    });
    frame.addEventListener("load", applyThemeToFrame, { once: true });
    const script = win.document.createElement("script");
    script.textContent = `(() => {
      const onerror = window.onerror;
      document.open();
      window.onerror = onerror;
      document.write(${JSON.stringify(baseStyle + html)});
      document.close();
    })();`;
    win.document.body.appendChild(script);
    // document.open 会重置事件监听器，写入页面后再绑定。
    const owner = session;
    win.addEventListener("pagehide", () => owner.dispose(), { once: true });
  } catch (err) {
    pushLog("error", [err]);
  }
}

function setInteracting(active) {
  document.body.classList.toggle("interacting", active);
}

function bind() {
  const grip = el("grip");
  grip.onpointerdown = (e) => {
    if (e.button !== 0) return;
    grip.setPointerCapture(e.pointerId);
    dragOffset = { x: e.clientX, y: e.clientY };
    setInteracting(true);
  };
  grip.onpointermove = () => {
    if (dragOffset) send("drag", dragOffset);
  };
  grip.onlostpointercapture = () => {
    if (dragOffset) send("drop", dragOffset);
    dragOffset = null;
    setInteracting(resizing);
  };

  const resize = el("resize");
  resize.onpointerdown = (e) => {
    if (e.button !== 0) return;
    resize.setPointerCapture(e.pointerId);
    resizing = true;
    setInteracting(true);
    send("resize-start");
  };
  resize.onpointermove = () => {
    if (resizing) send("resize");
  };
  resize.onlostpointercapture = () => {
    if (resizing) send("resize-end");
    resizing = false;
    setInteracting(!!dragOffset);
  };

  el("pin").onclick = () => send("toggle-top");
  el("refresh").onclick = () => send("refresh");
  el("logs").onclick = () => setLogOpen(!logOpen);
  el("error-dot").onclick = () => setLogOpen(true);
  el("log-close").onclick = () => setLogOpen(false);
  el("log-clear").onclick = clearLogs;
  el("log-copy").onclick = () => {
    const content = logs
      .map((entry) => `${entry.time} [${entry.level}] ${entry.text}`)
      .join("\n");
    if (!content) return;
    if (safeUtools.copyText) safeUtools.copyText(content);
    else widgetQuickcommand.writeClipboard?.(content);
    safeUtools.showNotification?.("已复制组件日志");
  };
  el("locate").onclick = () => send("locate");
  el("edit").onclick = () => send("edit");
  el("close").onclick = () => send("disable");
  renderLogs();
  window.addEventListener("pagehide", () => {
    closing = true;
    session?.dispose();
    send("dispose");
  });
}

ipcRenderer.on("qc-widget-state", (event, next) => {
  if (parentId != null && parentId !== event.senderId) return;
  if (parentId == null) {
    parentId = event.senderId;
    bind();
  }
  if (closing) return;
  if (next.dispose) {
    closing = true;
    const drained = session?.dispose();
    currentFrame?.remove();
    Promise.resolve(drained).then(() => {
      send("disposed");
      window.close();
    });
    return;
  }
  const prevHtml = state?.html;
  state = next;
  document.title = next.title;
  el("title").textContent = next.title;
  el("badge").hidden = !next.preview;
  el("locate").hidden = !!next.preview;
  el("edit").hidden = !!next.preview;
  el("close").title = next.preview ? "关闭预览" : "禁用并关闭组件";
  el("pin-label").textContent = next.alwaysOnTop ? "置顶" : "普通";
  el("pin").title = next.alwaysOnTop ? "当前置顶，点击改为普通窗口" : "当前普通窗口，点击置顶";
  document.body.classList.toggle("dark", !!next.dark);
  document.body.classList.toggle("transparent", !!next.transparent);
  document.body.classList.toggle("pinned", !!next.alwaysOnTop);
  document.body.classList.toggle("preview", !!next.preview);

  if (next.reload || prevHtml !== next.html || !currentFrame) {
    renderHtml(next.html || "");
  } else {
    applyThemeToFrame();
  }
});

require("../host/windowReady").announceReady();
