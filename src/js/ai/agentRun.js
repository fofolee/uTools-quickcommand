const programs = require("../../../plugin/lib/run/programs");
const languages = Object.keys(programs).filter(
  (key) => programs[key].bin || ["quickcommand", "cmd"].includes(key)
);

const { workflowGuide } = require("../../../plugin/lib/ai/workflowGuide");
const runGuide = workflowGuide() +
  "\n外部解释器沿用 PATH 和 Alias，需确认版本时用 qc_get_environment 的 probe。涉及外部写入等副作用先征得用户同意。\n";

function withSnippet(tools, available = tools) {
  const run = tools.find((t) => t.function.name === "qc_run_command");
  if (!run) return available;
  const { input, timeout } = run.function.parameters.properties;
  return [
    ...available,
    {
      type: "function",
      function: {
        name: "run_snippet",
        description:
          "依赖现场时先在本机独立验证一个假设，读取输出后再写依赖它的代码或节点。仅打印必要字段，不保存。quickcommand 使用 (async()=>{ ... })()，无顶层 await，可用 fs、path、os、axios，平台用 os.platform()，不依赖 process。用标准输出查看结果，超时仅停止等待。",
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["reason", "program", "code"],
          properties: {
            reason: { type: "string", description: "简述验证目的" },
            program: { type: "string", enum: languages },
            code: { type: "string", description: "完整可执行的片段" },
            input,
            timeout,
          },
        },
      },
    },
  ];
}

async function agentCall(mcp, name, args, approve, onStart) {
  if (name === "run_snippet") {
    const { program, code, reason, input, timeout } = args;
    if (
      !languages.includes(program) ||
      typeof code !== "string" ||
      !code.trim()
    )
      throw Error("请提供受支持的语言和可执行代码");
    args = {
      command: {
        program,
        cmd: code,
        features: { explain: reason || "临时验证" },
        output: "text",
      },
      input,
      timeout,
    };
  } else if (name !== "qc_run_command") {
    return mcp.call(name, args, approve);
  }
  const result = await mcp.call("qc_run_command", args, approve, onStart);
  delete result.command;
  return result;
}

// 首页和编辑器共用宿主生成的目录，小上下文按预算降级。
function scriptGuideOptions(config, language) {
  const size = Number(config?.contextK) || 256;
  const html = language === "html";
  const detail = size < 16 ? "namespaces" : size < 64 ? "names" : html ? "full" : "catalog";
  return html ? { language, detail } : { detail };
}

module.exports = { withSnippet, agentCall, runGuide, scriptGuideOptions };
