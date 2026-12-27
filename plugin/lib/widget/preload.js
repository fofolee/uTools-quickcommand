const { ipcRenderer } = require("electron");
const {
  WIDGET_BLOCKED_APIS,
  omitQuickcommandApis,
} = require("../quickcommandProfile");

// 先加载 quickcommand（内部复用宿主 db / 平台能力），随后将全局 utools 替换为精简版以防泄漏特权 API。
window.lodashM = require("../lodashMini");
const safeUtools = require("../utoolsLite")();
const rawQuickcommand = require("../quickcommand");

const widgetQuickcommand = omitQuickcommandApis(
  {
    ...rawQuickcommand,
    showMessageBox(message) {
      safeUtools.showNotification?.(String(message));
    },
  },
  WIDGET_BLOCKED_APIS,
  window.lodashM.cloneDeep
);

window.utools = safeUtools;

const baseStyle = `<style>
::-webkit-scrollbar { width: 5px; height: 5px; }
::-webkit-scrollbar-thumb { border-radius: 10px; background: rgba(160, 160, 160, 0.45); }
::-webkit-scrollbar-track { background: transparent; }
html, body { margin: 0; padding: 0; background: transparent; }
</style>`;

let parentId = null;
let state = null;
let currentFrame = null;
let dragOffset = null;
let resizing = false;

const el = (id) => document.getElementById(id);
const send = (action, value) => {
  if (parentId != null) ipcRenderer.sendTo(parentId, "qc-widget", action, value);
};

function createContext() {
  const notify = (...args) => widgetQuickcommand.showMessageBox(args.join(" "));
  return {
    quickcommand: window.lodashM.cloneDeep(widgetQuickcommand),
    utools: window.lodashM.cloneDeep(safeUtools),
    parent: undefined,
    console: { log: notify, error: notify },
    onerror: (message) => notify(message),
  };
}

function applyThemeToFrame() {
  const doc = currentFrame?.contentDocument;
  if (!doc?.body || !state) return;
  if (!state.transparent) {
    doc.body.style.color = state.dark ? "#f4f6fb" : "";
  }
}

function renderHtml(html) {
  const stage = el("stage");
  const frame = document.createElement("iframe");
  frame.sandbox = "allow-scripts allow-forms";
  frame.title = state?.title || "桌面组件";
  stage.replaceChildren(frame);
  currentFrame = frame;

  const win = frame.contentWindow;
  if (!frame.contentDocument || !win) {
    frame.srcdoc = baseStyle + html;
    return;
  }
  Object.assign(win, createContext());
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
  el("locate").onclick = () => send("locate");
  el("edit").onclick = () => send("edit");
  el("close").onclick = () => send("disable");
  window.addEventListener("pagehide", () => send("dispose"));
}

ipcRenderer.on("qc-widget-state", (event, next) => {
  if (parentId != null && parentId !== event.senderId) return;
  if (parentId == null) {
    parentId = event.senderId;
    bind();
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
