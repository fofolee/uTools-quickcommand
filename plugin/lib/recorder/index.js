const { spawn, execFile } = require("child_process");
const path = require("path");
const fs = require("fs");
const readline = require("readline");
const { promisify } = require("util");

// Only the foreground UI owns the recorder. No service, startup hooks or files of recorded actions.
function adapter(target) {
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
          fs.readFileSync(path.join(dir, "mac.jxa"), "utf8"),
          arg,
        ],
      ];
    case "win32":
      return [
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          fs.readFileSync(path.join(dir, "windows.ps1"), "utf8"),
        ],
        { QC_TARGET: Buffer.from(arg).toString("base64") },
      ];
    case "linux":
      if (process.env.XDG_SESSION_TYPE === "wayland" || !process.env.DISPLAY)
        throw Error("桌面录制需要 X11 会话，Wayland 下可录制 uBrowser");
      return [
        "python3",
        ["-c", fs.readFileSync(path.join(dir, "linux.py"), "utf8"), arg],
      ];
    default:
      throw Error("当前系统不支持桌面录制");
  }
}
function options(env) {
  return { env: { ...process.env, ...env }, windowsHide: true };
}
let active;
function start(onAction, onEnd) {
  if (active) throw Error("已有录制任务");
  const [file, args, env] = adapter();
  const child = spawn(file, args, {
    ...options(env),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let error = "",
    finished = false;
  const timeout = setTimeout(() => finish("已达到 5 分钟录制上限"), 300000);
  function finish(reason) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    active = null;
    child.kill();
    onEnd(reason);
  }
  active = () => finish("");
  child.stderr.on("data", (chunk) => {
    error = (error + chunk).slice(-600);
  });
  child.on("error", (e) => finish(e.message));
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
  return active;
}
async function focus(app, windowId, selector) {
  if (!app) throw Error("缺少目标应用");
  const [file, args, env] = adapter({ app, windowId, selector });
  await promisify(execFile)(file, args, { ...options(env), timeout: 6000 });
}
function press(app, selector) {
  if (!selector || process.platform === "linux")
    throw Error("当前平台没有可用的控件标识");
  return focus(app, undefined, selector);
}
module.exports = { start, focus, press };
