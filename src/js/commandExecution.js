import { generateFlowsCode } from "js/composer/generateCode";
import { dbManager } from "js/utools.js";
import programs from "js/options/programs.js";
import specialVars from "js/options/specialVars.js";

export function prepareCommand(source) {
  const command = window.lodashM.cloneDeep(source);
  if (!command.output) command.output = "text";
  if (command.program === "quickcomposer") command.cmd = generateFlowsCode(command.flows);
  return command;
}

export function executeCommand(command, enterData, profile, callback) {
  const code = assignSpecialVars(command.cmd, enterData);
  switch (command.program) {
    case "quickcommand":
    case "quickcomposer":
      window.runCodeInSandbox(code, callback, { enterData });
      break;
    case "html":
      callback(code);
      break;
    default:
      return window.runCodeFile(code, getCommandOpt(command, profile),
        command.output === "terminal" ? {} : false, callback);
  }
}

function getCommandOpt(command, profile) {
  const option =
    command.program === "custom"
      ? { ...command.customOptions }
      : { ...programs[command.program] };
  option.scptarg = command.scptarg || "";
  option.charset = command.charset || {};
  option.envPath = profile.envPath.trim() || "";
  option.alias = profile.alias.trim() || "";
  return option;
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
