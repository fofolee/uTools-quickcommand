const { ipcRenderer } = require("electron");
const { dimensions, fit, bounds } = require("./layout");
// App.init 会将全局 utools 换成没有创建窗口权限的精简版。
const { createBrowserWindow, getDisplayNearestPoint, getCursorScreenPoint, dbStorage } = utools;
const positionKey = "dockPosition";
let active;

function dispose() {
  active?.stop();
  active = null;
}

ipcRenderer.on("qc-dock", (event, action, value) => {
  if (!active || active.win.isDestroyed()) return dispose();
  if (event.senderId !== active.win.webContents.id) return;
  active.handle(action, value);
});

module.exports = function openCommandDock(initial, hooks) {
  if (active && !active.win.isDestroyed()) active.win.destroy();
  dispose();
  let state = initial;
  const canMatch = () => state.matchApps && !!state.candidates?.length;
  const empty = () => !state.items.length && !canMatch();
  let editing = empty();
  let foreground, stopWatching, matchError;
  let items = state.items;
  const matches = () => canMatch() ? require("./match").matchedItems(state, foreground) : [];
  function syncWatcher() {
    if (!canMatch()) {
      stopWatching?.();
      stopWatching = foreground = matchError = null;
    } else if (!stopWatching) {
      stopWatching = require("./foreground").watchForeground((info, error) => {
        // 点击悬浮栏、菜单或主窗口时保留上一个外部应用的上下文。
        if (/^utools(\.app|\.exe)?$/i.test(info?.app)) return;
        foreground = info;
        matchError = error;
        if (editing) return error && render();
        if (menu) return;
        // 不同应用命中相同命令时只更新执行上下文，避免重建图标和打断拖拽。
        const next = matches();
        if (!error && items.length === state.items.length + next.length &&
            next.every((item, i) => item.code === items[state.items.length + i].code)) return;
        render(next);
      });
    }
  }
  let hidden = false;
  let ready = false;
  let trialTimer;
  // 仅在窗口显示或权益变化时计时，调整外观、固定命令不会续期。
  function syncTrial() {
    clearTimeout(trialTimer);
    if (state.trialMinutes) {
      trialTimer = setTimeout(() => {
        if (active?.win !== win || !state.trialMinutes || win.isDestroyed()) return;
        handle("close");
      }, state.trialMinutes * 60_000);
    }
  }
  let menu = null;
  const saved = dbStorage.getItem(positionKey);
  let area = getDisplayNearestPoint(
    saved ? { x: saved.x, y: saved.y } : getCursorScreenPoint()
  ).workArea;
  const size = () => dimensions({ ...state, items }, false, area);
  let position = fit(size(), area, saved || {});
  let anchor = position;
  function frame() {
    if (menu) {
      const dynamic = items.find(item => item.code === menu.code)?.dynamic;
      return bounds(fit({ width: 186, height: dynamic ? 121 : 156 }, area, menu));
    }
    return editing
      ? bounds(fit(dimensions(state, true), area, position))
      : bounds(position, hidden);
  }
  const win = createBrowserWindow(
    "lib/dock/index.html",
    {
      title: "快捷命令悬浮栏",
      ...frame(),
      frame: false,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      webPreferences: { preload: "lib/dock/preload.js" },
    },
    () => {
      if (active?.win !== win || win.isDestroyed()) return;
      ready = true;
      syncWatcher();
      render();
      // 显示悬浮栏时保留主窗口焦点，用户主动点击后仍可输入。
      if (typeof win.showInactive === "function") win.showInactive();
      else win.show();
      syncTrial();
    }
  );

  function render(dynamic) {
    if (!ready) return;
    if (win.isDestroyed()) return dispose();
    if (empty()) editing = true;
    const { candidates, ...view } = state;
    items = editing ? state.items : state.items.concat(dynamic || matches());
    if (menu && !items.some((item) => item.code === menu.code)) menu = null;
    position = fit(size(), area, anchor);
    hidden = hidden && !editing && state.autoHide && !!position.edge;
    win.setBounds(frame());
    ipcRenderer.sendTo(win.webContents.id, "qc-dock-state", {
      ...view,
      items,
      matchError,
      canMatch: !!canMatch(),
      hidden,
      editing,
      edge: position.edge,
      menu: menu?.code,
      catalog: editing ? hooks.catalog() : undefined,
    });
  }

  function handle(action, value) {
    switch (action) {
      case "dispose":
        return dispose();
      case "close":
        dispose();
        win.destroy();
        return;
      case "context": {
        if (editing || hidden) return;
        menu = null;
        if (items.some((item) => item.code === value)) {
          const { x, y } = getCursorScreenPoint();
          menu = { code: value, x: x - 16, y: y - 20 };
        }
        break;
      }
      case "run": {
        const { code, paths } = value;
        const item = items.find(item => item.code === code);
        if (!menu && item && !item.disabled)
          hooks.activate("run", code, paths, item.dynamic ? foreground : undefined);
        return;
      }
      case "command": {
        if (!menu || !["edit", "locate", "remove"].includes(value)) return;
        const { code } = menu;
        const dynamic = items.find(item => item.code === code)?.dynamic;
        menu = null;
        render();
        if (value === "remove") {
          if (!dynamic) hooks.change("pin", code);
        } else hooks.activate(value, code, undefined, dynamic ? foreground : undefined);
        return;
      }
      case "edit":
        menu = null;
        editing = !!value;
        break;
      case "hide":
        if (menu || !position.edge || !state.autoHide || editing || hidden === value) return;
        hidden = !!value;
        break;
      case "drag":
      case "drop": {
        if (editing || hidden || !Number.isFinite(value?.x) || !Number.isFinite(value?.y)) return;
        const point = getCursorScreenPoint();
        area = getDisplayNearestPoint(point).workArea;
        position = fit(
          size(),
          area,
          {
            x: point.x - value.x,
            y: point.y - value.y,
          },
          action === "drop"
        );
        if (action === "drag") return win.setBounds(frame());
        anchor = position;
        const { x, y, edge } = position;
        dbStorage.setItem(positionKey, { x, y, edge });
        break;
      }
      default:
        return hooks.change(action, value);
    }
    render();
  }

  try {
    const unsubscribe = hooks.subscribe((next) => {
      const changed = state.trialMinutes !== next.trialMinutes;
      state = next;
      if (ready) syncWatcher();
      if (ready && changed) syncTrial();
      render();
    });
    active = {
      win, handle,
      stop() {
        clearTimeout(trialTimer);
        stopWatching?.();
        unsubscribe();
      },
    };
    return {
      close: () => handle("close"),
    };
  } catch (error) {
    win.destroy();
    throw error;
  }
};
