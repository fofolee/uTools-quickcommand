const { readRange } = require("../../../plugin/lib/ai/readRange");
const { withSnippet } = require("./agentRun");
const { splitAssistantText } = require("./assistantText");

const { memoryMessage } = require("../../../plugin/lib/ai/contextWindow");

function trimHistory(history, maxCharacters = Infinity) {
  // 摘要锚定到首条保留消息，显示历史不变，后续只发送摘要和边界之后的正文。
  const boundary = history.findLastIndex(m => m.contextSummary);
  const result = [];
  let size = 0;
  for (let index = history.length - 1; index >= Math.max(0, boundary); index -= 1) {
    const message = history[index];
    if (!["user", "assistant"].includes(message.role)) continue;
    const raw = String(message.content || "");
    const content =
      message.role === "assistant" ? splitAssistantText(raw).answer : raw;
    if (!content) continue;
    if (size + content.length > maxCharacters) break;
    result.unshift({ role: message.role, content });
    size += content.length;
  }
  if (boundary >= 0) result.unshift(memoryMessage(history[boundary].contextSummary));
  return result;
}

function createInitialContext(editorContext, maxCodeLength = 6000) {
  const code = editorContext.code || "";
  const halfLength = Math.floor(maxCodeLength / 2);
  const visibleCode =
    code.length <= maxCodeLength
      ? code
      : `${code.slice(
          0,
          halfLength
        )}\n\n/* 中间内容已省略，请用 read_code 按 query 或 startLine 读取 */\n\n${code.slice(
          -halfLength
        )}`;
  return {
    ...editorContext,
    selectedText:
      editorContext.selectedText?.length > maxCodeLength
        ? undefined
        : editorContext.selectedText,
    code: visibleCode,
    codeTruncated: code.length > maxCodeLength,
  };
}

function findUniqueText(code, oldText) {
  if (typeof oldText !== "string" || !oldText) {
    throw new Error("old_text 不能为空");
  }
  const firstIndex = code.indexOf(oldText);
  if (firstIndex < 0) {
    throw new Error("未找到 old_text，请重新读取最新代码");
  }
  if (code.indexOf(oldText, firstIndex + oldText.length) >= 0) {
    throw new Error("old_text 出现多次，请提供更大的唯一上下文");
  }
  return firstIndex;
}

function editorTools(tools = [], hasDraft = true) {
  const available = tools.filter(({ function: spec }) =>
    ["qc_api", "qc_get_environment"].includes(spec.name)
  );
  const run = tools.find((t) => t.function.name === "qc_run_command");
  if (run && hasDraft) {
    const { input, timeout, validateOnly, renderHtml } =
      run.function.parameters.properties;
    available.push({
      type: "function",
      function: {
        name: "run_current_command",
        description:
          "直接读取并运行编辑器当前草稿，不保存。只校验时传 validateOnly=true。无需传代码或命令配置。",
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: { input, timeout, validateOnly, renderHtml },
        },
      },
    });
  }
  return withSnippet(tools, available);
}

function draftParams(draft, code, options = {}) {
  const { input, timeout, validateOnly } = options;
  const command = JSON.parse(JSON.stringify(draft));
  command.cmd = code;
  command.features.explain ||= "未命名草稿";
  return {
    command,
    input,
    timeout,
    validateOnly,
    ...(options.renderHtml === true && { renderHtml: true }),
  };
}

module.exports = {
  editorTools,
  draftParams,
  trimHistory,
  createInitialContext,
  findUniqueText,
  readRange,
};
