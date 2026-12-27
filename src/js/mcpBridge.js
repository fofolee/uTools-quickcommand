import { iconBridge } from "./commandIcon";
import { isWidgetCommand } from "./commandRules";
import { previewDesktopWidget } from "./commandWidgets";
import { editorVersionStore as history } from "./editorVersionStore";
import { aiConversationStore } from "./aiConversationStore";
import { generateFlowsCode } from "./composer/generateCode";

// 定时任务和 MCP 均等待脚本返回的 Promise 或外部进程退出。
export async function executeScript(app, command, logger, input) {
  const source =
    command.program === "quickcomposer"
      ? generateFlowsCode(command.flows)
      : command.cmd;
  const code =
    input === undefined
      ? source
      : source.replace(/\{\{input\}\}/g, () => input);
  if (["quickcommand", "quickcomposer"].includes(command.program)) {
    await window.evalCodeInSandbox(code, {
      console: logger,
      ...(input === undefined
        ? {}
        : {
            enterData: {
              code: command.features?.code,
              type: "text",
              payload: input,
            },
          }),
    });
    return;
  }
  const option =
    command.program === "custom"
      ? command.customOptions
      : app.programs[command.program];
  if (
    !option?.bin &&
    !(command.program === "cmd" && window.processPlatform === "win32")
  )
    throw Error("当前环境无法后台执行此命令");
  await new Promise((resolve, reject) => {
    const child = window.runCodeFile(
      code,
      {
        ...option,
        charset: command.charset || {},
        scptarg: command.scptarg || "",
        envPath: app.nativeProfile.envPath,
        alias: app.nativeProfile.alias,
      },
      false,
      (stdout, stderr) => {
        if (stdout) logger.log(stdout);
        if (stderr) logger.error(stderr);
      },
      false
    );
    child.once("error", reject);
    child.once("close", (status) =>
      status === 0 ? resolve() : reject(Error("退出码 " + status))
    );
  });
}

function serializable(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return String(value);
  }
}

export function createMcpBridge(app) {
  return {
    history,
    icons: iconBridge,
    removeHistory(code) {
      history.clearVersions(code);
      aiConversationStore.clearConversation(code);
    },
    async runCommand(command, input, timeout) {
      const start = Date.now();
      const logs = [],
        output = [];
      let timer,
        error,
        finished = false;
      const record =
        (level) =>
        (...values) => {
          if (finished) return;
          const args = values.map(serializable);
          logs.push({ level, args });
          if (level === "log") output.push(...args);
          if (level === "error") error = args.join(" ") || "脚本报告错误";
        };
      const logger = Object.fromEntries(
        ["log", "info", "warn", "error", "debug", "clear"].map((level) => [
          level,
          record(level),
        ])
      );
      async function execute() {
        if (command.program !== "html")
          return executeScript(app, command, logger, input ?? "");
        if (isWidgetCommand(command)) {
          const cmd = command.cmd.replace(/\{\{input\}\}/g, () => input ?? "");
          previewDesktopWidget({ ...command, cmd });
          logger.log("已请求以桌面组件窗口预览 HTML");
          return;
        }
        const result = app.$refs.view?.$refs.result;
        if (app.$route.name !== "configuration" || !result)
          throw Error("请先打开快捷命令主页再预览 HTML");
        result.runResult = [];
        const cmd = command.cmd.replace(/\{\{input\}\}/g, () => input ?? "");
        await result.runCurrentCommand({ ...command, cmd, output: "html" });
        logger.log("已请求在插件中预览 HTML");
      }
      try {
        await Promise.race([
          execute(),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(Error(`超过${timeout}ms未响应，已停止等待`)),
              timeout
            );
          }),
        ]);
      } catch (e) {
        error = String(e?.message || e);
      } finally {
        finished = true;
        clearTimeout(timer);
      }
      return {
        ok: error === undefined,
        code: command.features.code,
        output,
        logs,
        durationMs: Date.now() - start,
        ...(error !== undefined ? { error } : {}),
      };
    },
  };
}
