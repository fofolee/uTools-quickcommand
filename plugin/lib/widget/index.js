const { ipcRenderer } = require("electron");
const { whenReady } = require("../host/windowReady");
const { WIDGET_BOUNDS, isWidgetCommand, normalizeWidget } = require("./schema");
const {
  readWidgetState,
  getWidgetBounds,
  setWidgetBounds,
} = require("./state");
const { clampSize, placeWidget, fitDrag, fitResize } = require("./layout");

// App.init 会将全局 window.utools 替换为精简版，在模块顶层捕获完整宿主 API。
const host = utools;
const PREVIEW_KEY = "__widget_preview__";
const windows = new Map();
const closing = new Map();
let hooks = {};
let darkOverride = null;

function isDark() {
  if (typeof darkOverride === "boolean") return darkOverride;
  return !!host.isDarkColors?.();
}

function supportsCurrentPlatform(command) {
  const platform = command?.features?.platform;
  return !platform?.length || platform.includes(process.platform);
}

function areaForPoint(point) {
  if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) {
    return host.getDisplayNearestPoint(point).workArea;
  }
  if (typeof host.getPrimaryDisplay === "function") {
    return host.getPrimaryDisplay().workArea;
  }
  return host.getDisplayNearestPoint(host.getCursorScreenPoint()).workArea;
}

function findEntryBySender(senderId) {
  for (const entry of windows.values()) {
    if (!entry.win.isDestroyed() && entry.win.webContents.id === senderId) {
      return entry;
    }
  }
  return null;
}

function sendState(entry, { reload = false } = {}) {
  if (!entry.ready || entry.win.isDestroyed()) return;
  ipcRenderer.sendTo(entry.win.webContents.id, "qc-widget-state", {
    code: entry.code,
    title: entry.title,
    html: entry.html,
    alwaysOnTop: entry.alwaysOnTop,
    transparent: entry.transparent,
    preview: entry.preview,
    dark: isDark(),
    reload,
  });
}

function handleMessage(entry, action, value) {
  const { win, key, code, preview } = entry;
  switch (action) {
    case "dispose":
      if (windows.get(key) === entry) windows.delete(key);
      return;
    case "drag":
    case "drop": {
      if (!Number.isFinite(value?.x) || !Number.isFinite(value?.y)) return;
      const point = host.getCursorScreenPoint();
      const area = areaForPoint(point);
      entry.bounds = fitDrag(entry.bounds, area, point, value);
      win.setBounds(entry.bounds);
      if (action === "drop" && !preview) {
        setWidgetBounds(code, entry.bounds, host);
      }
      return;
    }
    case "resize-start":
      entry.resizeOrigin = {
        bounds: { ...entry.bounds },
        point: host.getCursorScreenPoint(),
      };
      return;
    case "resize":
    case "resize-end": {
      if (!entry.resizeOrigin) return;
      const point = host.getCursorScreenPoint();
      const area = areaForPoint(entry.resizeOrigin.bounds);
      entry.bounds = fitResize(
        entry.resizeOrigin.bounds,
        area,
        entry.resizeOrigin.point,
        point
      );
      win.setBounds(entry.bounds);
      if (action === "resize-end") {
        entry.resizeOrigin = null;
        if (!preview) setWidgetBounds(code, entry.bounds, host);
      }
      return;
    }
    case "toggle-top": {
      const next = !entry.alwaysOnTop;
      entry.alwaysOnTop = next;
      entry.config.alwaysOnTop = next;
      win.setAlwaysOnTop?.(next);
      sendState(entry, { reload: false });
      if (!preview) hooks.onToggleTop?.(code, next);
      return;
    }
    case "refresh":
      sendState(entry, { reload: true });
      return;
    case "edit":
      if (!preview) hooks.onEdit?.(code);
      return;
    case "locate":
      if (!preview) hooks.onLocate?.(code);
      return;
    case "disable":
      close(key);
      if (!preview) hooks.onDisable?.(code);
      return;
    case "log":
      if (value && typeof value === "object") {
        hooks.onLog?.(
          {
            code,
            name: entry.title,
            program: "html",
            trigger: "widget",
            preview,
          },
          value
        );
      }
      return;
    default:
      return;
  }
}

ipcRenderer.on("qc-widget", (event, action, value) => {
  if (action === "disposed") {
    closing.get(event.senderId)?.();
    return;
  }
  const entry = findEntryBySender(event.senderId);
  if (!entry) return;
  handleMessage(entry, action, value);
});

function close(key) {
  const entry = windows.get(key);
  if (!entry) return;
  entry.cancelReady?.();
  windows.delete(key);
  const { win } = entry;
  if (win.isDestroyed()) return;
  if (!entry.ready) return win.destroy();

  // destroy 不保证触发页面卸载。按窗口 ID 等待清理，不影响同一命令重新开窗。
  const id = win.webContents.id;
  const destroy = () => {
    clearTimeout(timer);
    closing.delete(id);
    if (!win.isDestroyed()) win.destroy();
  };
  const timer = setTimeout(destroy, 3000);
  closing.set(id, destroy);
  try {
    win.hide?.();
    ipcRenderer.sendTo(id, "qc-widget-state", { dispose: true });
  } catch {
    destroy();
  }
}

function closePreview() {
  close(PREVIEW_KEY);
}

function closeAll() {
  for (const key of [...windows.keys()]) close(key);
}

function focusWindow(win) {
  win.show?.();
  win.focus?.();
}

function open(command, options = {}) {
  if (!isWidgetCommand(command)) return null;
  const preview = !!options.preview;
  const focus = !!options.focus;
  if (!preview && !supportsCurrentPlatform(command)) {
    close(command.features?.code);
    return null;
  }
  const widget = normalizeWidget(command.widget);
  const code = command.features?.code || "";
  const key = preview ? PREVIEW_KEY : code;
  if (!key) return null;
  const title =
    command.features?.explain || (preview ? "桌面组件预览" : "桌面组件");
  const html = typeof command.cmd === "string" ? command.cmd : "";

  const existing = windows.get(key);
  let preserveBounds = null;
  if (existing && !existing.win.isDestroyed()) {
    if (existing.transparent !== widget.transparent) {
      // Electron 创建后不支持动态切换 transparent，原位重建窗口。
      preserveBounds = { ...existing.bounds };
      close(key);
    } else {
      const htmlChanged = existing.html !== html;
      const topChanged = existing.alwaysOnTop !== widget.alwaysOnTop;
      const sizeChanged =
        existing.config.width !== widget.width ||
        existing.config.height !== widget.height;
      existing.title = title;
      existing.html = html;
      existing.config = { ...widget };
      existing.alwaysOnTop = widget.alwaysOnTop;
      if (topChanged) existing.win.setAlwaysOnTop?.(widget.alwaysOnTop);
      if (sizeChanged) {
        const area = areaForPoint(existing.bounds);
        const sized = clampSize(widget.width, widget.height, area);
        existing.bounds = placeWidget(sized, area, {
          x: existing.bounds.x,
          y: existing.bounds.y,
        });
        existing.win.setBounds(existing.bounds);
        if (!preview) setWidgetBounds(code, existing.bounds, host);
      }
      sendState(existing, { reload: htmlChanged });
      if (focus) focusWindow(existing.win);
      return existing.win;
    }
  } else if (existing) {
    windows.delete(key);
  }

  const saved =
    preserveBounds ||
    (preview
      ? null
      : options.savedBounds
      ? options.savedBounds[code]
      : getWidgetBounds(code, host));
  const area = areaForPoint(saved || host.getCursorScreenPoint());
  const bounds = placeWidget(
    {
      width: saved?.width ?? widget.width,
      height: saved?.height ?? widget.height,
    },
    area,
    saved,
    [...windows.values()]
      .filter(
        (entry) => !entry.win.isDestroyed() && (preview || !entry.preview)
      )
      .map((entry) => entry.bounds)
  );

  const win = host.createBrowserWindow(
    "lib/widget/index.html",
    {
      title,
      ...bounds,
      minWidth: WIDGET_BOUNDS.minWidth,
      minHeight: WIDGET_BOUNDS.minHeight,
      maxWidth: WIDGET_BOUNDS.maxWidth,
      maxHeight: WIDGET_BOUNDS.maxHeight,
      frame: false,
      transparent: widget.transparent,
      hasShadow: !widget.transparent,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: widget.alwaysOnTop,
      show: false,
      webPreferences: {
        preload: "lib/widget/preload.js",
        devTools: !!host.isDev?.(),
      },
    },
    () => {}
  );

  const entry = {
    key,
    code,
    title,
    html,
    preview,
    transparent: widget.transparent,
    alwaysOnTop: widget.alwaysOnTop,
    config: { ...widget },
    bounds,
    resizeOrigin: null,
    ready: false,
    win,
  };
  windows.set(key, entry);
  entry.cancelReady = whenReady(
    win,
    () => {
      if (windows.get(key) !== entry || entry.ready) return;
      entry.ready = true;
      sendState(entry, { reload: true });
      if (focus) focusWindow(win);
      else if (typeof win.showInactive === "function") win.showInactive();
      else win.show?.();
    },
    (err) => {
      if (windows.get(key) === entry) close(key);
      console.warn("组件加载失败", title, err);
    }
  );
  return win;
}

function sync(commandsMap = {}, enabledCodes = []) {
  const enabledSet = new Set(enabledCodes);
  for (const [key, entry] of [...windows.entries()]) {
    if (entry.preview) continue;
    const command = commandsMap[key];
    if (
      !enabledSet.has(key) ||
      !command ||
      !isWidgetCommand(command) ||
      !supportsCurrentPlatform(command)
    ) {
      close(key);
    }
  }
  // Reserve restored positions before placing widgets with no local bounds.
  const { bounds } = readWidgetState(host);
  const ordered = [...enabledSet].sort(
    (a, b) => Number(!!bounds[b]) - Number(!!bounds[a])
  );
  for (const code of ordered) {
    const command = commandsMap[code];
    if (
      command &&
      isWidgetCommand(command) &&
      supportsCurrentPlatform(command)
    ) {
      open(command, { savedBounds: bounds });
    }
  }
}

function setDark(dark) {
  darkOverride = typeof dark === "boolean" ? dark : null;
  for (const entry of windows.values()) {
    sendState(entry, { reload: false });
  }
}

function setHooks(nextHooks = {}) {
  hooks = nextHooks || {};
}

module.exports = {
  PREVIEW_KEY,
  setHooks,
  open,
  close,
  closePreview,
  closeAll,
  sync,
  setDark,
};
