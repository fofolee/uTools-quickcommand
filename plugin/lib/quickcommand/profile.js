// 桌面组件 HTML 的接口边界定义。
const MAIN_WINDOW_UI_APIS = Object.freeze([
  "showInputBox",
  "showButtonBox",
  "showConfirmBox",
  "showTextArea",
  "showSelectList",
  "updateSelectList",
  "showWaitButton",
  "closeWaitButton",
  "listenKeydown",
  "removeListener",
]);

const WIDGET_BLOCKED_APIS = Object.freeze([
  ...MAIN_WINDOW_UI_APIS,
  "sleep",
  "enterData",
  "payload",
]);

function omitQuickcommandApis(source, blocked = [], clone) {
  const copy = typeof clone === "function" ? clone(source) : { ...source };
  for (const key of blocked) {
    delete copy[key];
  }
  return copy;
}

// 普通 HTML 可能复用外层运行上下文，卸载时只终止当前页面启动的常驻任务。
function bindPageSpawn(api, runContext) {
  if (typeof api.spawn !== "function") return;
  const spawn = api.spawn;
  const tasks = new Set();
  let disposed = false;
  api.spawn = (code, options = {}) => {
    if (disposed) throw new Error("页面已卸载");
    const opts = { ...options, runContext };
    for (const key of ["onData", "onError", "onExit"]) {
      const fn = opts[key];
      if (typeof fn === "function") {
        opts[key] = (...args) => disposed ? undefined : fn(...args);
      }
    }
    const task = spawn(code, opts);
    tasks.add(task);
    task.exited.then(() => tasks.delete(task));
    return task;
  };
  return () => {
    disposed = true;
    for (const task of tasks) task.kill();
    tasks.clear();
  };
}

// 组件只开放已有的只读系统信息模块，避免注入文件、自动化等整套编排能力。
function widgetComposer(os) {
  return { system: { os: { ...os } } };
}

module.exports = {
  widgetComposer,
  bindPageSpawn,
  MAIN_WINDOW_UI_APIS,
  WIDGET_BLOCKED_APIS,
  omitQuickcommandApis,
};
