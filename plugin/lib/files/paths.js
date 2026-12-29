const fs = require("fs");
const path = require("path");
const os = require("os");

const pluginHost = typeof window !== "undefined" && window.utools;
function resolveHost(host) {
  if (host) return host;
  // App 初始化后 window.utools 已精简，内部存储仍使用预加载时的目录。
  if (pluginHost?.getPluginLocalDataPath || pluginHost?.getPluginTempPath) return pluginHost;
  return typeof window !== "undefined" ? window.utools : global.utools;
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function resolveTempDir(dir = "quickcommandTempDir", host) {
  const api = resolveHost(host);
  if (typeof api?.getPluginTempPath === "function") {
    try {
      const pluginTemp = api.getPluginTempPath();
      if (typeof pluginTemp === "string" && pluginTemp) {
        return pluginTemp;
      }
    } catch {}
  }
  return path.join(os.tmpdir(), dir);
}

function resolveLocalDataDir(subDir = "", host) {
  const api = resolveHost(host);
  let baseDir = "";
  if (typeof api?.getPluginLocalDataPath === "function") {
    try {
      const localData = api.getPluginLocalDataPath();
      if (typeof localData === "string" && localData) {
        baseDir = localData;
      }
    } catch {}
  }
  if (!baseDir && typeof api?.getPath === "function") {
    try {
      const userData = api.getPath("userData");
      if (typeof userData === "string" && userData) {
        baseDir = path.join(userData, "quickcommand");
      }
    } catch {}
  }
  if (!baseDir) {
    baseDir = path.join(os.tmpdir(), "quickcommand");
  }
  return subDir ? path.join(baseDir, subDir) : baseDir;
}

const getQuickcommandDataDir = (subDir = "", host) => {
  return ensureDir(resolveLocalDataDir(subDir, host));
};

const getQuickcommandTempFile = (ext, name, dir = "quickcommandTempDir") => {
  if (!name) {
    name = `${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
  }
  const tempDir = ensureDir(resolveTempDir(dir));
  return path.join(tempDir, ext ? `${name}.${ext}` : name);
};

const getQuickcommandFolderFile = (name, ext = "", subDir = "", host) => {
  const folderPath = getQuickcommandDataDir(subDir, host);
  return path.join(folderPath, ext ? `${name}.${ext}` : name);
};

module.exports = {
  resolveTempDir,
  resolveLocalDataDir,
  getQuickcommandDataDir,
  getQuickcommandTempFile,
  getQuickcommandFolderFile,
};
