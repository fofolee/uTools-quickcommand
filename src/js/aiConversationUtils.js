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

module.exports = {
  sanitizeConversationMessage,
};
