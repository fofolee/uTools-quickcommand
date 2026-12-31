const treeKill = require("tree-kill");

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

function sendKill(pid, signal) {
  return new Promise((resolve) => {
    try {
      treeKill(pid, signal, () => resolve());
    } catch {
      resolve();
    }
  });
}

function killProcessTree(pid, { signal = "SIGTERM", graceMs = 1500 } = {}) {
  if (!Number.isInteger(pid) || pid <= 0) return Promise.resolve();
  if (!isProcessAlive(pid)) return Promise.resolve();

  return sendKill(pid, signal).then(() => {
    if (signal === "SIGKILL" || graceMs <= 0) return;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (!isProcessAlive(pid)) return resolve();
        sendKill(pid, "SIGKILL").then(resolve);
      }, graceMs);
      timer.unref?.();
    });
  });
}

// Shell 退出后，孙进程可能还持有输出管道。进程组的有效期跟随 close 而非 exit。
function createTerminator(child, grouped) {
  let stopped = false;
  let timer;
  function forceStop() {
    timer = undefined;
    try { process.kill(-child.pid, "SIGKILL"); } catch {}
  }
  child.once("close", () => {
    // 孙进程重定向输出后不再阻塞 close。请求停止时，在页面销毁前清理同组残留。
    if (timer) {
      clearTimeout(timer);
      forceStop();
    }
    stopped = true;
  });
  return (options) => {
    if (stopped || !child.pid) return;
    stopped = true;
    if (!grouped) {
      if (child.exitCode === null && child.signalCode === null)
        return killProcessTree(child.pid, options);
      return;
    }
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      return;
    }
    timer = setTimeout(forceStop, 1500);
    timer.unref?.();
  };
}

module.exports = {
  createTerminator,
  isProcessAlive,
  killProcessTree,
};
