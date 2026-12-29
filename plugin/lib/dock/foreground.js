const { spawn, execFile } = require("child_process");
const { readlink, readFile } = require("fs").promises;
const path = require("path");
const { promisify } = require("util");
const { createInterface } = require("readline");

async function x11(line) {
  const xid = line.match(/# (0x[\da-f]+)/i)?.[1];
  if (!Number(xid)) return null;
  const { stdout } = await promisify(execFile)("xprop",
    ["-id", xid, "_NET_WM_PID", "WM_CLASS", "_NET_WM_NAME", "WM_NAME"], { timeout: 1500 });
  const pid = Number(stdout.match(/_NET_WM_PID.*= (\d+)/)?.[1]);
  const appPath = pid ? await readlink("/proc/" + pid + "/exe").catch(() => "") : "";
  const [, instance, cls] = stdout.match(/WM_CLASS.*= "([^"]*)", "([^"]*)"/) || [];
  const title = stdout.match(/^(?:_NET_)?WM_NAME\(.*?\) = "(.*)"$/m)?.[1] || "";
  return { id: Number(xid), app: path.basename(appPath) || instance || cls,
    appPath, class: cls, title, pid, instance };
}

async function source() {
  if (process.platform === "darwin") {
    const script = await readFile(path.join(__dirname, "foreground.jxa"), "utf8");
    return ["/usr/bin/osascript", ["-l", "JavaScript", "-e", script], JSON.parse];
  }
  if (process.platform === "win32") {
    // 单独缓存监听程序，避免复用旧版 window.exe 或中断正在执行的编排。
    const exe = await require("../csharp").getCsharpFeatureExe("window", false, "dockForeground");
    return [exe, ["-watch"], (line) => {
      const win = JSON.parse(line);
      if (!win?.processName) return null;
      return { ...win, id: win.handle, appPath: win.processPath,
        app: path.basename(win.processPath) || win.processName + ".exe" };
    }];
  }
  if (process.env.XDG_SESSION_TYPE === "wayland" || process.env.WAYLAND_DISPLAY)
    throw new Error("Wayland 暂不支持匹配前台应用");
  if (!process.env.DISPLAY) throw new Error("未连接到 X11 显示器，无法匹配当前应用");
  return ["xprop", ["-root", "-spy", "_NET_ACTIVE_WINDOW"], x11];
}

function watchForeground(update) {
  let child, stopped = false, sequence = 0;
  function stop() {
    stopped = true;
    child?.kill();
  }
  function fail(error) {
    if (stopped) return;
    stop();
    update(null, error?.message || "无法监听当前应用，请检查系统环境");
  }
  source().then(([file, args, decode]) => {
    if (stopped) return;
    child = spawn(file, args, { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    child.on("error", error => {
      if (file === "xprop" && error.code === "ENOENT")
        return fail(new Error("匹配当前应用需要安装 xprop"));
      fail();
    });
    child.on("exit", () => fail());
    createInterface({ input: child.stdout }).on("line", async (line) => {
      const ticket = ++sequence;
      let info;
      try { info = await decode(line); } catch { info = null; }
      if (!stopped && ticket === sequence) update(info);
    });
  }).catch(fail);
  return stop;
}

module.exports = { watchForeground };
