// Hidden renderers throttle DOM timers. Keep the historical PID handle and
// perform the wait outside the renderer, including for quickcommand.asyncSleep.
const { execFile, execFileSync } = require("child_process");

let sleepScript;
function sleepArgs(ms) {
  const delay = Math.max(0, Math.trunc(Number(ms) || 0));
  if (!Number.isFinite(delay) || delay > 0x7fffffff) {
    throw new RangeError("Invalid timer delay");
  }
  if (process.platform === "win32") {
    if (!sleepScript || !require("fs").existsSync(sleepScript)) {
      sleepScript = require("../files/paths").getQuickcommandTempFile(
        "vbs",
        "SleepVBSScript"
      );
      require("fs").writeFileSync(
        sleepScript,
        "WScript.Sleep CLng(WScript.Arguments(0))"
      );
    }
    return ["cscript.exe", ["//nologo", sleepScript, String(delay)]];
  }
  return ["sleep", [String(delay / 1000)]];
}

function sleep(ms) {
  execFileSync(...sleepArgs(ms), { windowsHide: true });
}

const pending = new Map();

function setTimeout(callback, ms, ...args) {
  const child = execFile(...sleepArgs(ms), { windowsHide: true }, () => {
    if (pending.get(child.pid) !== child) return;
    pending.delete(child.pid);
    callback(...args);
  });
  if (!child.pid) throw new Error("无法启动计时进程");
  pending.set(child.pid, child);
  return child.pid;
}

function clearTimeout(pid) {
  const child = pending.get(Number(pid));
  if (!child) return;
  pending.delete(child.pid);
  child.kill("SIGKILL");
}

function asyncSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = { sleep, setTimeout, clearTimeout, asyncSleep };
