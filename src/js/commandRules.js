// uTools 要求至少一条指令。仅在保存和注册时展开默认名称，草稿保留空规则。
function resolveTriggers({ cmds, explain }) {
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

function editableTriggers({ features: { cmds, explain }, triggerByName }) {
  // 旧数据没有标记，仅将唯一且与名称完全相同的关键词视为默认值。
  const matchesName = cmds.length === 1 && cmds[0] === explain;
  return matchesName && triggerByName !== false ? [] : cmds;
}

function outputRestriction(program, mainPush, output) {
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

module.exports = { resolveTriggers, editableTriggers, outputRestriction };
