const {
  WIDGET_DEFAULTS,
  WIDGET_BOUNDS,
  isWidgetCommand,
  createDefaultWidget,
  normalizeWidget,
} = require("../widget/schema");

// uTools 要求至少一条指令。仅在保存和注册时展开默认名称，草稿保留空规则。
function resolveTriggers({ cmds = [], explain }, isWidget = false) {
  if (isWidget) {
    return { triggerByName: false, cmds: [] };
  }
  const rules = cmds.filter((cmd) => typeof cmd !== "string" || cmd.trim());
  return {
    triggerByName: rules.length === 0,
    cmds: rules.length
      ? rules.map((cmd) =>
          typeof cmd === "string" ? cmd : { ...cmd, label: explain }
        )
      : [explain],
  };
}

function editableTriggers(command) {
  if (isWidgetCommand(command)) return [];
  const {
    features: { cmds, explain },
    triggerByName,
  } = command;
  // 旧数据没有标记，仅将唯一且与名称完全相同的关键词视为默认值。
  const matchesName = cmds.length === 1 && cmds[0] === explain;
  return matchesName && triggerByName !== false ? [] : cmds;
}

function outputRestriction(program, mainPush, output, isWidget = false) {
  if (isWidget) return output === "html" ? "" : "桌面组件仅支持 HTML 输出";
  if (mainPush) return output === "text" ? "" : "搜索面板推送仅支持纯文本输出";
  if (program === "html")
    return output === "html" ? "" : "HTML 环境仅支持 HTML 输出";
  if (
    output === "terminal" &&
    ["quickcommand", "quickcomposer"].includes(program)
  ) {
    return "当前命令在插件内运行。请切换到 Shell、Python 等外部脚本环境后使用终端。";
  }
  return "";
}

const getCmdType = (cmds, isWidget = false) => {
  if (isWidget) return "widget";
  if (!cmds?.length) return "key";
  const firstCmdType = cmds[0].type || "key";
  if (!cmds.find((x) => typeof x !== "string")) return "key";
  if (!cmds.find((x) => x.type !== firstCmdType)) return firstCmdType;
  return "professional";
};

const getFeatureCode = (cmds, isWidget = false) => {
  return `${getCmdType(cmds, isWidget)}_${Math.random()
    .toString(16)
    .slice(2, 10)
    .padEnd(8, "0")}`;
};

const programs = require("../run/programs");
const platforms = ["win32", "linux", "darwin"];

function getDefaultCommand(program = "quickcommand") {
  const command = {
    program,
    features: {
      icon: (programs[program] || programs.quickcommand).icon,
      explain: "",
      platform: [...platforms],
      mainPush: false,
      cmds: [],
    },
    output: program === "html" ? "html" : "text",
    tags: [],
  };
  if (program !== "quickcomposer") {
    Object.assign(command, {
      cmd: "",
      scptarg: "",
      charset: { scriptCode: "", outputCode: "" },
      customOptions: { bin: "", argv: "", ext: "" },
    });
  }
  return command;
}

module.exports = {
  resolveTriggers,
  editableTriggers,
  outputRestriction,
  getDefaultCommand,
  getFeatureCode,
  platforms,
  WIDGET_DEFAULTS,
  WIDGET_BOUNDS,
  isWidgetCommand,
  createDefaultWidget,
  normalizeWidget,
};
