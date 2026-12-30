// 桌面组件 HTML 的接口边界定义。
const DIALOG_APIS = Object.freeze([
  "showInputBox",
  "showButtonBox",
  "showConfirmBox",
  "showTextArea",
  "showSelectList",
]);

const MAIN_WINDOW_UI_APIS = Object.freeze([
  ...DIALOG_APIS,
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

module.exports = {
  DIALOG_APIS,
  MAIN_WINDOW_UI_APIS,
  WIDGET_BLOCKED_APIS,
  omitQuickcommandApis,
};
