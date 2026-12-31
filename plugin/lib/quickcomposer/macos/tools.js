const { execFile } = require("child_process");
const { promisify } = require("util");
const execute = promisify(execFile);
const path = require("path");

async function run(command, args, input) {
  if (process.platform !== "darwin") throw Error("此操作仅支持 macOS");
  const pending = execute("/usr/bin/" + command, args, {
    maxBuffer: 16 * 1024 * 1024,
  });
  pending.child.stdin.end(input);
  try {
    return (await pending).stdout;
  } catch (error) {
    const detail = error.stderr?.match(
      /execution error: (?:Error: )*(.+?) \(-?\d+\)\s*$/
    );
    if (detail) throw Error(detail[1]);
    throw error;
  }
}

function absolute(file) {
  if (!file || !path.isAbsolute(file)) throw Error("请输入绝对路径");
  return file;
}

module.exports = {
  async spotlight(name, folder) {
    if (!name?.trim() || name.startsWith("-"))
      throw Error("请输入有效的文件名关键词");
    const args = ["-0"];
    if (folder) args.push("-onlyin", absolute(folder));
    args.push("-name", name);
    return (await run("mdfind", args)).split("\0").filter(Boolean);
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
  pickElement: controls("pick"),
  clickElement: element("clickElement"),
  waitElement: element("waitElement"),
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
  return async (name = "", target = "", reuse = false) => {
    if (action !== "apps" && !name?.trim()) throw Error("请填写应用名称");
    if (action === "pressButton" && !target.trim())
      throw Error("请填写按钮名称");
    return JSON.parse(
      await run("osascript", [
        "-l",
        "JavaScript",
        path.join(__dirname, "controls.jxa"),
        action,
        name.trim(),
        target.trim(),
        ...(action === "pressButton" && reuse === true ? ["reuse"] : []),
      ])
    );
  };
}

function element(action) {
  return (app, windowTitle, kind, name, index, mouse = false, moveOnly = false) =>
    controlRequest(action, app, { windowTitle, kind, name, index, mouse, moveOnly });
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
  return JSON.parse(
    await run(
      "osascript",
      [
        "-l",
        "JavaScript",
        path.join(__dirname, "controls.jxa"),
        action,
        app.trim(),
      ],
      JSON.stringify(options)
    )
  );
}
