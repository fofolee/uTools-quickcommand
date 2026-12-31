const { promises: fs, constants } = require("fs");
const path = require("path");

const builds = new Map();
const timeout = 180000;
const week = 7 * 86400000;

async function isBuilt(file) {
  try {
    await fs.access(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

// Expire only older versions of the same tool. Windows may still have one open.
async function expire(file, pattern) {
  const dir = path.dirname(file);
  for (const name of await fs.readdir(dir).catch(() => [])) {
    if (name === path.basename(file) || !pattern.test(name)) continue;
    const old = path.join(dir, name);
    try {
      if (Date.now() - (await fs.stat(old)).mtimeMs > week)
        await fs.unlink(old);
    } catch {}
  }
}

async function build(file, pattern, compile) {
  const dir = path.dirname(file);
  const lock = file + ".lock";
  const deadline = Date.now() + timeout + 15000;
  while (!(await isBuilt(file))) {
    // Other windows and scheduled jobs may not share the same JS process.
    try {
      await fs.mkdir(lock);
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      const state = await fs.stat(lock).catch(() => null);
      if (state && Date.now() - state.mtimeMs > timeout + 10000)
        await fs.rmdir(lock).catch(() => {});
      if (Date.now() > deadline) throw Error("等待自动化工具编译超时，请重试");
      await new Promise((resolve) => setTimeout(resolve, 120));
      continue;
    }
    try {
      if (await isBuilt(file)) return file;
      const tmp = await fs.mkdtemp(path.join(dir, ".build-"));
      try {
        const output = await compile(tmp, timeout);
        await fs.rename(output, file);
      } finally {
        await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
      }
      if (typeof window !== "undefined")
        window.dispatchEvent?.(new Event("qc-automation-built"));
      await expire(file, pattern);
      return file;
    } finally {
      await fs.rmdir(lock).catch(() => {});
    }
  }
  return file;
}

function cachedExecutable(file, pattern, compile) {
  if (!builds.has(file)) {
    const pending = build(file, pattern, compile).finally(() =>
      builds.delete(file)
    );
    builds.set(file, pending);
  }
  return builds.get(file);
}

module.exports = { cachedExecutable, isBuilt };
