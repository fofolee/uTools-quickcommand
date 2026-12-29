const fs = require("fs");
const path = require("path");
const programs = require("../run/programs");
const { localEnvironment } = require("../run/environment");

function describe(host) {
  const { envPath, alias } = localEnvironment(host);
  const dirs = (envPath || process.env.PATH || "")
    .split(path.delimiter)
    .filter(Boolean);
  const windows = process.platform === "win32";
  const extensions = windows
    ? (process.env.PATHEXT || ".EXE;.CMD;.BAT").split(";")
    : [""];
  const interpreters = {};
  for (const language of [
    "python",
    "javascript",
    "shell",
    "ruby",
    "php",
    "perl",
    "lua",
    "powershell",
  ]) {
    const bin = programs[language]?.bin;
    if (!bin) continue;
    const entry = (interpreters[language] = { bin, onPath: false });
    // 只返回已知程序是否存在。不要暴露用户目录或把 PATH 里的程序当成可信代码。
    entry.onPath = dirs.some((dir) =>
      extensions.some((ext) => {
        try {
          const file = path.join(dir, bin + ext);
          fs.accessSync(file, fs.constants.X_OK);
          return fs.statSync(file).isFile();
        } catch {
          return false;
        }
      })
    );
  }
  return {
    pathSource: envPath ? "设置中的 PATH" : "宿主 PATH",
    aliasConfigured: !!alias,
    interpreters,
    note: "onPath 是静态查找，Alias、WSL 等可能改变实际解释器。nodeVersion 是宿主版本。需要外部版本时用 probe=python 或 javascript，按实际脚本环境运行，需运行权限。",
  };
}

function versionCommand(program) {
  const cmd =
    program === "python"
      ? "import sys\nprint('.'.join(map(str,sys.version_info[:3])))"
      : program === "javascript"
      ? "console.log(process.versions.node)"
      : "";
  if (!cmd) throw Error("probe 仅支持 python 或 javascript");
  return {
    program,
    cmd,
    output: "text",
    features: { explain: "按本机 PATH 和 Alias 检查解释器版本" },
  };
}
module.exports = { describe, versionCommand };
