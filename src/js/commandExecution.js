import { scriptEnvironment } from "../../plugin/lib/run/environment";
import { passwordContext } from "./composer/core/passwords";
import { editorRun } from "js/composer/core/trace";
import { generateFlowsCode } from "js/composer/runtime";
import { dbManager } from "js/utools.js";
import programs from "js/options/programs.js";
import specialVars from "js/options/specialVars.js";

export function prepareCommand(source) {
  const command = window.lodashM.cloneDeep(source);
  if (!command.output) command.output = "text";
  if (source[editorRun]) {
    command[editorRun] = source[editorRun];
    command.cmd = source[editorRun].code;
  }
  else if (command.program === "quickcomposer") command.cmd = generateFlowsCode(command.flows);
  return command;
}

export function executeCommand(command, enterData, profile, callback, options = {}) {
  const code = assignSpecialVars(command.cmd, enterData);
  const trigger = options.trigger || "manual";
  const featureCode = command.features?.code || "";
  const commandName = command.features?.explain || featureCode || "未命名命令";
  const runContext =
    options.runContext ||
    window.qcRunManager?.startRun({
      code: featureCode,
      name: commandName,
      program: command.program,
      trigger,
      output: command.output,
      inputPreview: enterData?.payload,
      autoFinishOnIdle: command.program !== "html",
    });

  const runId = runContext?.runId || "";
  const stop = (reason = "已手动终止") => {
    if (!runId) return false;
    return window.qcRunManager?.stopRun(runId, reason) || false;
  };

  const makeHandle = (child = null) => ({
    runId,
    runContext,
    child,
    stop,
  });

  switch (command.program) {
    case "quickcommand":
    case "quickcomposer":
      window.runCodeInSandbox(
        code,
        callback,
        { enterData, ...passwordContext(command), ...command[editorRun]?.start(enterData, runContext) },
        { runContext }
      );
      return makeHandle(null);
    case "html":
      callback(code);
      return makeHandle(null);
    default: {
      const inTerminal = command.output === "terminal";
      if (inTerminal) {
        runContext?.appendLog({
          level: "system",
          stream: "system",
          text: "已在系统终端中启动执行，无法捕获终端输出与退出码。",
        });
      }
      const child = window.runCodeFile(
        code,
        getCommandOpt(command, profile),
        inTerminal ? {} : false,
        callback,
        true,
        {
          runContext,
          ownsContext: true,
          onExit: (exitCode, signal) => {
            options.onExit?.(exitCode, signal);
          },
          onError: (err) => {
            options.onError?.(err);
          },
        }
      );
      if (inTerminal && runContext && !runContext.isFinished) {
        // 终端模式只记录启动过程，不阻塞日志状态
        runContext.finish({ status: "success", exitCode: 0 });
      }
      return makeHandle(child);
    }
  }
}

function getCommandOpt(command, profile) {
  const option =
    command.program === "custom"
      ? { ...command.customOptions }
      : { ...programs[command.program] };
  option.scptarg = command.scptarg || "";
  option.charset = command.charset || {};
  return Object.assign(option, scriptEnvironment(profile));
}

function escapeItem(item) {
  // 无论什么类型，先转为String
  if (typeof item === "object") {
    try {
      item = JSON.stringify(item);
    } catch (_) {
      item = item.toString();
    }
  } else {
    item = item.toString();
  }
  // 通过JSON.stringify，将所有特殊字符转义，输出为一个带双引号的字符串
  item = JSON.stringify(item)
    // 去掉两边双引号
    .slice(1, -1)
    // 单独转义单引号、反引号
    .replace(/`|'/g, "\\$&")
    // 转义双括号
    .replace(/\{\{/g, "\\{\\{");
  // .replace("$", '$$$')
  return item;
}

// 特殊变量赋值
function assignSpecialVars(cmd, enterData) {
  let userData = dbManager.userData.all();
  let spVars = window.lodashM.filter(specialVars, (sp) => sp.repl);
  window.lodashM.forIn(spVars, (val, key) => {
    let label = val.label.slice(0, -2);
    if (cmd.includes(label)) {
      let replData = label === "{{usr:" ? userData : enterData;
      cmd = cmd.replace(val.match, (x) =>
        escapeItem(val.repl(x, replData))
      );
    }
  });
  return cmd;
}
