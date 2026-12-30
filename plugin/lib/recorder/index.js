const { spawn, execFile } = require("child_process");
const path = require("path");
const fs = require("fs");
const readline = require("readline");
const { promisify } = require("util");

// Only the foreground UI owns the recorder. No service, startup hooks or files of recorded actions.
async function adapter(target, text = false, elements = false) {
  const dir = __dirname;
  const arg = target ? JSON.stringify(target) : "";
  switch (process.platform) {
    case "darwin":
      return [
        "/usr/bin/osascript",
        [
          "-l",
          "JavaScript",
          "-e",
          (!elements
            ? ""
            : `const controls = (() => {
            ${fs.readFileSync(
              path.join(dir, "../quickcomposer/macos/controls.jxa"),
              "utf8"
            )}
            return {hoverTarget, pickedFields, text};
          })();\n`) + fs.readFileSync(path.join(dir, "mac.jxa"), "utf8"),
          arg,
          text ? "text" : "",
        ],
      ];
    case "win32": {
      const exe = await require("../csharp").getCsharpFeatureExe("recorder");
      return [
        exe,
        target
          ? [
              "replay",
              target.app,
              String(target.windowId || 0),
              target.selector || "",
            ]
          : ["record", String(process.pid), ...(text ? ["text"] : [])],
      ];
    }
    case "linux":
      if (
        process.env.XDG_SESSION_TYPE === "wayland" ||
        process.env.WAYLAND_DISPLAY ||
        !process.env.DISPLAY
      )
        throw Error("桌面录制需要 X11 会话，Wayland 下可录制 uBrowser");
      return [
        "python3",
        ["-c", fs.readFileSync(path.join(dir, "linux.py"), "utf8"), arg],
      ];
    default:
      throw Error("当前系统不支持桌面录制");
  }
}
let active;
function start(onAction, onEnd, options = {}) {
  if (active) throw Error("已有录制任务");
  let child;
  let error = "",
    finished = false;
  function finish(reason) {
    if (finished) return;
    finished = true;
    active = null;
    child?.kill();
    onEnd(reason);
  }
  active = () => finish("");
  adapter(null, options.text === true, options.elements === true)
    .then(([file, args]) => {
      if (finished) return;
      child = spawn(file, args, {
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      child.stderr.on("data", (chunk) => {
        error = (error + chunk).slice(-600);
      });
      child.on("error", (e) =>
        finish(
          file === "python3" && e.code === "ENOENT"
            ? "未找到 python3，请先安装 Python 3"
            : e.message
        )
      );
      child.on("close", (code, signal) => {
        if (signal) return finish("系统录制进程异常终止（" + signal + "）");
        finish(code ? error || "系统录制进程退出，请检查权限" : "");
      });
      readline.createInterface({ input: child.stdout }).on("line", (line) => {
        if (finished) return;
        try {
          onAction(JSON.parse(line));
        } catch (e) {
          finish(e.message);
        }
      });
    })
    .catch((e) => finish(e.message || String(e)));
  return active;
}
async function focus(app, windowId, selector) {
  if (!app) throw Error("缺少目标应用");
  const [file, args] = await adapter({ app, windowId, selector });
  await promisify(execFile)(file, args, { windowsHide: true, timeout: 6000 });
}
function press(app, selector) {
  if (!selector || process.platform === "linux")
    throw Error("当前平台没有可用的控件标识");
  return focus(app, undefined, selector);
}
module.exports = { start, focus, press };
