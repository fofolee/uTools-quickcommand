utools.getAppVersion() < "2.6.1" && alert("请升级 uTools 至最新版本");
// -----------------------------------------------------------------
const fs = require("fs");
const os = require("os");
const electron = require("electron");
const path = require("path");
const axios = require("axios");
const http = require("http");
const url = require("url");
const crypto = require("crypto");
const DOMPurify = require("dompurify");

require("ses");
const md5 = (input) => {
  return crypto.createHash("md5").update(input, "utf8").digest("hex");
};

window.openCommandDock = require("./lib/dock");
window.desktopWidgets = require("./lib/widget");
window.lodashM = require("./lib/shared/lodashMini");
window.pinyinMatch = require("pinyin-match");
window.DOMPurify = DOMPurify;

const { runCodeFile } = require("./lib/run/runCodeFile");
const { getQuickcommandTempFile, getQuickcommandDataDir } = require("./lib/files/paths");
const { createRunManager, createRunContext } = require("./lib/run");
const { runSandboxCode } = require("./lib/run/sandboxRunner");
const { formatError } = require("./lib/run/format");
const { pluginInfo, getUtoolsPlugins } = require("./lib/host/getUtoolsPlugins");
const {
  resolveFileToBase64,
  getFileInfo,
  getCurrentFolderPathFix,
  saveFile,
  getSelectFile,
  convertFilePathToUtoolsPayload,
} = require("./lib/files/utils");
window.pluginInfo = pluginInfo;
window.getUtoolsPlugins = getUtoolsPlugins;
window.resolveFileToBase64 = resolveFileToBase64;
window.readIconSource = require("./lib/files/iconSource");
window.getFileInfo = getFileInfo;
window.getCurrentFolderPathFix = getCurrentFolderPathFix;
window.saveFile = saveFile;
window.getSelectFile = getSelectFile;
window.convertFilePathToUtoolsPayload = convertFilePathToUtoolsPayload;

window.getuToolsLite = require("./lib/host/utoolsLite");
window.quickcommand = require("./lib/quickcommand");
window.quickcomposer = require("./lib/quickcomposer");
window.qcFlowPasswords = require("./lib/recorder/passwords").createVault(window.utools);
window.workflowRecorder = require("./lib/recorder");
window.quickcomposer.focusRecordedWindow = window.workflowRecorder.focus;
window.quickcomposer.pressRecordedControl = window.workflowRecorder.press;
// 注册 AI Agent 可调用的 MCP 工具（声明在 plugin.json 的 tools 字段里）
window.qcMcp = require("./lib/mcp").internal;
window.qcAgentFiles = require("./lib/ai/agentFiles").createAgentFiles(
  path.join(getQuickcommandDataDir(), "agent")
);
window.showUb = require("./lib/host/showDocs");
window.getQuickcommandTempFile = getQuickcommandTempFile;
window.getQuickcommandDataDir = getQuickcommandDataDir;
window.qcRunManager = createRunManager();
window.addEventListener?.("pagehide", () => window.qcRunManager.flush());

window.getSharedQcById = async (id) => {
  const url = "https://qc.qaz.ink/home/quick/script/getScript";
  const timeStamp = parseInt(new Date().getTime() / 1000);
  const { data } = await axios.get(url, {
    params: {
      id,
    },
    headers: {
      "verify-encrypt": md5("quickcommand666" + timeStamp),
      "verify-time": timeStamp,
    },
  });
  return JSON.stringify(data.data);
};

// 检测进程是否存在
let isProcessExits = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch (e) {
    return false;
  }
};

window.isAppVersion4 = () => utools.getAppVersion() >= "4.0.0";

// 多开检测
window.multiProcessDetection = () => {
  let pids = JSON.parse(localStorage.getItem("processes")) || [];
  if (pids.length) pids = pids.filter((x) => isProcessExits(x));
  pids.push(process.pid);
  localStorage.setItem("processes", JSON.stringify(pids));
  if (pids.length > 1) return true;
  return false;
};

window.htmlEncode = (value) => {
  let dom = quickcommand.htmlParse().querySelector("body");
  dom.innerText = value;
  return dom.innerHTML;
};

window.removeHtmlTags = (value) => {
  return quickcommand.htmlParse(value).querySelector("body").innerText;
};

window.hexEncode = (text) => Buffer.from(text, "utf8").toString("hex");
window.hexDecode = (text) => Buffer.from(text, "hex").toString("utf8");
window.base64Decode = (text) => Buffer.from(text, "base64").toString("utf8");

window.processPlatform = process.platform;
if (process.platform === "win32") window.windowsBuild = Number(os.release().split(".")[2]);
window.joinPath = path.join;

window.clipboardReadText = () => electron.clipboard.readText();

// Only expression substitution needs a synchronous, local return value.
const { execute } = require("./lib/worker/host")(window.utools);
window.evalCodeInSandbox = (code, addVars = {}, options = {}) => {
  if (options.runContext) return execute(code, addVars, options.runContext, { evaluate: true });
  const runContext = createRunContext({
    code: options.code || "",
    name: options.name || "沙箱脚本",
    program: options.program || "quickcommand",
    trigger: options.trigger || "manual",
  });
  return runSandboxCode({
    code,
    sandboxBase: require("./lib/run/bindings")(window.getuToolsLite(), quickcomposer),
    baseQuickcommand: quickcommand,
    addVars,
    runContext,
    awaitResult: true,
  });
};

window.runCodeInSandbox = (code, callback, addVars = {}, options = {}) => {
  const runContext =
    options.runContext ||
    window.qcRunManager.startRun({
      code: options.code || "",
      name: options.name || "沙箱脚本",
      program: options.program || "quickcommand",
      trigger: options.trigger || "manual",
      autoFinishOnIdle: true,
    });
  execute(code, addVars, runContext, { callback }).catch(() => {
    // The worker already reported the error to the callback and run manager.
  });
};

window.runCodeFile = runCodeFile;
const dbStorage = utools.dbStorage;

let httpServer;
window.quickcommandHttpServer = () => {
  let run = (port = 33442) => {
    let httpResponse = (res, code, result) => {
      // 只收受一次 console.log，接收后就关闭连接
      if (res.finished) return;
      res.writeHead(code, {
        "Content-Type": "text/html",
      });
      if (result) res.write(result);
      res.end();
    };
    let runUserCode = (res, userVars, req) => {
      let cmd = dbStorage.getItem("cfg_serverCode") || "";
      const runContext = window.qcRunManager.startRun({
        code: "__server__",
        name: "快捷命令后台服务",
        program: "quickcommand",
        trigger: "server",
        inputPreview: `${req.method} ${req.url} ${JSON.stringify(userVars || {})}`,
        autoFinishOnIdle: true,
      });
      // 不需要返回输出的提前关闭连接
      if (!cmd.includes("console.log")) httpResponse(res, 200);
      window.runCodeInSandbox(
        cmd,
        (stdout, stderr) => {
          // 错误返回 500（兼容字符串与数组）
          if (stderr) {
            const errText = Array.isArray(stderr)
              ? stderr.join(" ")
              : formatError(stderr).display;
            return httpResponse(res, 500, errText);
          }
          if (stdout && stdout.__clearQuickcommandRunResult) return;
          const outText = Array.isArray(stdout) ? stdout.join(" ") : String(stdout ?? "");
          return httpResponse(res, 200, outText);
        },
        userVars,
        { runContext }
      );
    };
    httpServer = http.createServer();
    httpServer.on("request", (req, res) => {
      if (req.method === "GET") {
        let parsedParams = window.lodashM.cloneDeep(
          url.parse(req.url, true).query
        );
        runUserCode(res, parsedParams, req);
      } else if (req.method === "POST") {
        let data = [];
        req.on("data", (chunk) => {
          data.push(chunk);
        });
        req.on("end", () => {
          let parsedParams;
          let params = data.join("").toString();
          // 先尝试作为 json 解析
          try {
            parsedParams = JSON.parse(params);
          } catch (error) {
            parsedParams = window.lodashM.cloneDeep(
              url.parse("?" + params, true).query
            );
          }
          runUserCode(res, parsedParams, req);
        });
      } else {
        httpResponse(res, 405);
      }
    });
    httpServer.listen(port, "localhost");
    httpServer.on("error", (err) => {
      utools.showNotification("快捷命令服务:", err);
    });
  };
  let stop = () => {
    if (!httpServer) return;
    httpServer.close();
  };
  return {
    run,
    stop,
  };
};
