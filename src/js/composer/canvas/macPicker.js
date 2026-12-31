// Each operation receives only the fields its runtime actually consumes.
const modes = {
  "app.launch": "window",
  "app.minimize": "window",
  "app.maximize": "window",
  "app.quit": "application",
  "app.hide": "application",
  "app.show": "application",
  "app.getWindows": "application",
  "app.getScriptDictionary": "application",
  "finder.activateWindow": "finderWindow",
  "tools.listButtons": "application",
  "tools.listMenus": "application",
  "tools.clickMenu": "application",
  "tools.readPage": "application",
  "tools.clickText": "application",
  "tools.listElements": "windowTitle",
  "tools.waitElement": "waitElement",
  "tools.clickElement": "clickElement",
  "tools.clickRow": "clickRow",
  "tools.pressButton": "pressButton",
  "tools.typeText": "application",
  "tools.wheel": "application",
  "tools.drag": "application",
  "tools.fillInput": "fillInput",
};
export function macPickerMode(op) {
  const prefix = "quickcomposer.macos.";
  return op?.startsWith(prefix) ? modes[op.slice(prefix.length)] : undefined;
}
export function pickedFields(op, mode, result) {
  const { app, id, windowTitle, kind, name, index, windowId } = result;
  const startup = op === "quickcomposer.macos.app.launch";
  const target = startup && id ? id : app;
  switch (mode) {
    case "application":
      if (
        op.endsWith(".tools.readPage") &&
        !["com.microsoft.edgemac", "com.google.Chrome"].includes(id)
      )
        throw Error(
          "读取页面仅支持 Microsoft Edge 和 Google Chrome，请重新拾取。"
        );
      return macPickerMode(op) === "window"
        ? { 0: target, 1: "" }
        : { 0: target };
    case "window":
      if (!windowId) throw Error("未能识别窗口 ID，请重新拾取。");
      return { 0: target, 1: String(windowId) };
    case "windowTitle":
      return { 0: app, 1: windowTitle };
    case "finderWindow":
      return { 0: Number(index) };
    case "pressButton":
      return { 0: app, 1: name, 3: !!result.byId };
    case "clickRow":
      return { 0: app, 1: windowTitle, 3: index };
    case "fillInput":
      return { 0: app, 1: windowTitle, 2: name, 4: index };
    case "waitElement":
    case "clickElement":
      return { 0: app, 1: windowTitle, 2: kind, 3: name, 4: index };
    default:
      throw Error("当前操作不支持拾取。");
  }
}
