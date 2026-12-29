const ARGUMENT_TOOLS = [
  "replace_code",
  "replace_selection",
  "write_code",
  "update_command_config",
];

function toPlainData(value) {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch (_) {
    return undefined;
  }
}

function sanitizeConversationMessage(message) {
  if (["user", "assistant"].includes(message.role)) {
    return {
      role: message.role,
      content: message.content || "",
      ...(message.fileNames?.length ? { fileNames: [...message.fileNames] } : {}),
      ...(message.imageCount ? { imageCount: message.imageCount } : {}),
    };
  }
  if (message.role !== "tool") return null;
  const result = message.result || {};
  return {
    role: "tool",
    id: message.id,
    toolName: message.toolName,
    status: message.status === "running" ? "error" : message.status,
    args: ARGUMENT_TOOLS.includes(message.toolName)
      ? toPlainData(message.args)
      : undefined,
    result: {
      success: result.success,
      ...(["qc_create_command", "qc_create_flow_command"].includes(message.toolName) && result.code
        ? { code: result.code }
        : {}),
      error: result.error,
      description: result.description,
      changedFields: Array.isArray(result.changedFields)
        ? toPlainData(result.changedFields)
        : undefined,
      diagnostics: Array.isArray(result.diagnostics)
        ? toPlainData(result.diagnostics)
        : undefined,
    },
    persisted: true,
  };
}

// 工具开始时结束当前文本段。每轮单独关联调用，避免不同请求复用相同 ID。
function createTimeline(messages) {
  const pending = new Map();
  let text;
  function append(message) {
    messages.push(message);
    return messages[messages.length - 1];
  }
  return {
    onStream(chunk) {
      if (!chunk) return;
      text ||= append({ role: "assistant", content: "" });
      text.content += chunk;
    },
    onToolStart({ id, name, args }) {
      text = null;
      pending.set(
        id,
        append({ role: "tool", id, toolName: name, args, status: "running" })
      );
    },
    onToolEnd({ id, success, result }) {
      const message = pending.get(id);
      if (!message) return;
      message.status = success ? "success" : "error";
      message.result = result;
      pending.delete(id);
    },
    finish(note) {
      for (const message of pending.values()) {
        message.status = "error";
        message.result = { error: note || "未收到工具结果" };
      }
      pending.clear();
      if (note || !text?.content.trim())
        append({ role: "assistant", content: note || "任务已结束。" });
    },
  };
}

module.exports = {
  createTimeline,
  sanitizeConversationMessage,
};
