const fs = require("fs");
const path = require("path");
const os = require("os");

function resolveTempDir(dir = "quickcommandTempDir") {
  const host = typeof window !== "undefined" ? window.utools : global.utools;
  if (typeof host?.getPluginTempPath === "function") {
    try {
      const pluginTemp = host.getPluginTempPath();
      if (typeof pluginTemp === "string" && pluginTemp) {
        return pluginTemp;
      }
    } catch {}
  }
  return path.join(os.tmpdir(), dir);
}

const getQuickcommandTempFile = (ext, name, dir = "quickcommandTempDir") => {
  if (!name) {
    name = `${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
  }
  const tempDir = resolveTempDir(dir);
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
  return path.join(tempDir, ext ? `${name}.${ext}` : name);
};

const getQuickcommandFolderFile = (name, ext) => {
  const folderPath = path.join(
    window.utools.getPath("userData"),
    "quickcommand"
  );
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }
  return path.join(folderPath, `${name}.${ext}`);
};

module.exports = { getQuickcommandTempFile, getQuickcommandFolderFile };
