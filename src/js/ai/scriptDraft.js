const { readRange, findUniqueText } = require("./editorAgentUtils");

// 仅保存首页已通过校验的完整脚本命令，不保存运行输入、日志或模型配置。
// 草稿不走同步数据库，生命周期与所属对话一致。
function isScript(command) {
  return (
    !!command?.program &&
    command.program !== "quickcomposer" &&
    !command.flows &&
    typeof command.cmd === "string" &&
    !!command.cmd.trim()
  );
}
const key = (id) => "qc_script_draft:" + id;
function loadScript(id) {
  if (!id) return;
  try {
    const command = JSON.parse(localStorage.getItem(key(id)));
    if (isScript(command)) return command;
  } catch {
    /* 本地数据不可用时不阻止打开会话 */
  }
}
function saveScript(id, command) {
  if (!id) return;
  if (command == null) localStorage.removeItem(key(id));
  else if (isScript(command))
    localStorage.setItem(key(id), JSON.stringify(command));
}

// 热更新前已打开的会话可能仍在内存中保留原始工具参数。
function liveDraft(history) {
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (m.role !== "tool" || m.status !== "success") continue;
    if (m.toolName === "qc_create_command") break;
    if (m.toolName === "qc_run_command" && isScript(m.args?.command))
      return m.args.command;
  }
}
const readTool = {
  type: "function",
  function: {
    name: "read_script_draft",
    description:
      "分段读取本对话上次校验通过的脚本草稿。后续运行或创建可传 useDraft=true，无需重写 command。",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: { type: "string" },
        startLine: { type: "integer" },
        count: { type: "integer" },
        column: { type: "integer" },
      },
    },
  },
};
function scriptSession(tools, adapter, history, native) {
  let command = adapter?.readScript?.() || liveDraft(history);
  function enable() {
    if (tools.includes(readTool)) return;
    tools.push(readTool);
    for (const [i, tool] of tools.entries()) {
      const fn = tool.function;
      const run = fn.name === "qc_run_command";
      if (!run && fn.name !== "qc_create_command") continue;
      const schema = fn.parameters;
      const properties = {
        ...schema.properties,
        useDraft: {
          type: "boolean",
          description: "复用本对话脚本草稿，与 command、code 互斥。",
        },
      };
      if (run) {
        properties.oldText = {
          type: "string",
          description: "useDraft 时可精确替换唯一片段，配合 newText。",
        };
        properties.newText = { type: "string" };
      }
      tools[i] = {
        ...tool,
        function: {
          ...fn,
          parameters: {
            ...schema,
            properties,
            required: (schema.required || []).filter((k) => k !== "command"),
          },
        },
      };
    }
  }
  if (command || native) enable();
  function read(args) {
    if (!command) throw Error("本机没有此对话的脚本草稿");
    const { cmd, ...config } = command;
    return { config, ...readRange(cmd, args) };
  }
  function resolve(name, args) {
    if (!["qc_run_command", "qc_create_command"].includes(name)) return args;
    const { useDraft, oldText, newText, ...rest } = args;
    if (useDraft !== true) {
      if (oldText !== undefined || newText !== undefined)
        throw Error("替换草稿片段需传 useDraft=true");
      return rest;
    }
    if (!command || rest.code !== undefined || rest.command !== undefined)
      throw Error("需有本机脚本草稿，useDraft 不可与 command 或 code 同传");
    const draft = JSON.parse(JSON.stringify(command));
    if (oldText !== undefined || newText !== undefined) {
      if (name !== "qc_run_command" || typeof newText !== "string")
        throw Error("请先用 qc_run_command 传 oldText 和 newText 校验修改");
      const start = findUniqueText(draft.cmd, oldText);
      draft.cmd =
        draft.cmd.slice(0, start) +
        newText +
        draft.cmd.slice(start + oldText.length);
    }
    return { ...rest, command: draft };
  }
  function record(name, args, result) {
    if (!result?.ok || !isScript(args.command)) return;
    if (name === "qc_run_command") {
      command = JSON.parse(JSON.stringify(args.command));
      enable();
      adapter?.saveScript?.(command);
      result.draftHint =
        "本对话可调用 read_script_draft，或使用 useDraft=true 复用草稿，不传 command。";
    } else if (
      name === "qc_create_command" &&
      command?.cmd === args.command.cmd &&
      command.program === args.command.program
    ) {
      command = undefined;
      adapter?.saveScript?.(null);
    }
  }
  return { read, resolve, record, pending: !!command };
}
module.exports = { loadScript, saveScript, scriptSession };
