const { spawn } = require("child_process");
const readline = require("readline");

// Only the foreground UI owns the recorder. No service, startup hooks or files of recorded actions.
async function adapter(text, elements) {
  switch (process.platform) {
    case "darwin":
      return [
        await require("../swift").executable(),
        [
          "record",
          String(process.pid),
          ...(text ? ["text"] : []),
          ...(elements ? ["elements"] : []),
        ],
      ];
    case "win32": {
      const exe = await require("../csharp").getCsharpFeatureExe("recorder");
      return [exe, ["record", String(process.pid), ...(text ? ["text"] : [])]];
    }
    case "linux":
      return require("../quickcomposer/system/x11").command();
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
  adapter(options.text === true, options.elements === true)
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
          const event = JSON.parse(line);
          if (event.kind === "ready") options.onReady?.();
          else onAction(event);
        } catch (e) {
          finish(e.message);
        }
      });
    })
    .catch((e) => finish(e.message || String(e)));
  return active;
}
module.exports = { start };
