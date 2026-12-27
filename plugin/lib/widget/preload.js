const { ipcRenderer } = require("electron");

// 在加载 quickcommand 之前捕获宿主 utools，随后替换为精简版以防泄漏特权 API。
const hostUtools = window.utools;
const nativeId = hostUtools.getNativeId();
window.lodashM = require("../lodashMini");
const safeUtools = require("../utoolsLite")();
const rawQuickcommand = require("../quickcommand");

const userData = {
  get(id) {
    const doc = hostUtools.db.get("usr_" + id);
    const data = doc?.data || {};
    return Object.prototype.hasOwnProperty.call(data, nativeId)
      ? data[nativeId]
      : data.common;
  },
  put(value, id, isNative = true) {
    const key = "usr_" + id;
    const doc = hostUtools.db.get(key);
    const data = doc?.data ? { ...doc.data } : {};
    if (isNative) data[nativeId] = value;
    else {
      data.common = value;
      delete data[nativeId];
    }
    const payload = doc?._rev ? { _id: key, data, _rev: doc._rev } : { _id: key, data };
    return !!hostUtools.db.put(payload)?.ok;
  },
  del(id) {
    return !!hostUtools.db.remove("usr_" + id)?.ok;
  },
  all() {
    return hostUtools.db.allDocs("usr_").map((item) => {
      const isNative = Object.prototype.hasOwnProperty.call(item.data || {}, nativeId);
      return {
        id: item._id.replace(/^usr_/, ""),
        value: isNative ? item.data[nativeId] : item.data?.common,
        isNative,
      };
    });
  },
};

const widgetQuickcommand = {
  ...rawQuickcommand,
  userData,
  showMessageBox(message) {
    safeUtools.showNotification?.(String(message));
  },
};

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
