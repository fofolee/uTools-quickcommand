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

module.exports = {
  isProcessAlive,
  killProcessTree,
};
