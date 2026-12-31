const { invoke } = require("../../swift");
const path = require("path");
function absolute(file) {
  if (!file || !path.isAbsolute(file)) throw Error("请输入绝对路径");
  return file;
}

module.exports = {
  async spotlight(name, folder) {
    if (!name?.trim() || name.startsWith("-"))
      throw Error("请输入有效的文件名关键词");
    if (folder) absolute(folder);
    return invoke("spotlight", { name, folder });
  },
  async listElements(app, windowTitle = "", kind = "all") {
    const items = await controls("elements")(app, windowTitle);
    if (!kind || kind === "all") return items;
    return items.filter((item) =>
      kind === "input" ? item.input : item.kind === kind
    );
  },
  clickText: (app, name, index) =>
    controlRequest("clickText", app, { name, index }),
  inspect: () => invoke("pick", { app: "inspect" }),
  pickElement: controls("pick"),
  clickElement: element("clickElement"),
  waitElement: (app, windowTitle, kind, name, index, condition) =>
    controlRequest("waitElement", app, {
      windowTitle,
      kind,
      name,
      index,
      disappear: condition === "disappear",
    }),
  fillInput: (app, windowTitle, name, value, index) =>
    controlRequest("fill", app, {
      windowTitle,
      name,
      kind: "input",
      index,
      value: String(value ?? ""),
    }),
  clickRow: (app, windowTitle, name, index) =>
    controlRequest("row", app, { windowTitle, name, kind: "AXRow", index }),
  async readPage(app, expected = "") {
    if (expected && typeof expected === "object") {
      if (!expected.url) throw Error("该列表行没有可核对的网址");
      expected = expected.url;
    }
    return controlRequest("readPage", app, { expected });
  },
  listApplications: controls("apps"),
  listMenus: controls("menus"),
  clickMenu: controls("clickMenu"),
  listButtons: controls("buttons"),
  pressButton: controls("pressButton"),
};

function controls(action) {
  return async (name = "", target = "", reuse = false, byId = false) => {
    if (action !== "apps" && !name?.trim()) throw Error("请填写应用名称");
    if (action === "pressButton" && !target.trim())
      throw Error("请填写按钮名称");
    return invoke(action, {
      app: name.trim(),
      target: target.trim(),
      reuse,
      byId,
    });
  };
}

function element(action) {
  return (
    app,
    windowTitle,
    kind,
    name,
    index,
    mouse = false,
    moveOnly = false
  ) =>
    controlRequest(action, app, {
      windowTitle,
      kind,
      name,
      index,
      mouse,
      moveOnly,
    });
}
async function controlRequest(action, app, options) {
  if (!app?.trim()) throw Error("请填写应用名称");
  if (action !== "readPage") {
    options.index = Number(options.index ?? 1);
    if (!Number.isInteger(options.index) || options.index < 1)
      throw Error("匹配序号必须为正整数");
    options.name = String(options.name ?? "").trim();
    options.windowTitle = String(options.windowTitle ?? "").trim();
    if (!options.name && action !== "row") throw Error("请指定目标控件名称");
  }
  return invoke(action, { ...options, app: app.trim() });
}
