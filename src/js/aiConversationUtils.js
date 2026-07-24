const EDIT_TOOLS = ["replace_code", "replace_selection", "write_code"];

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
    args: EDIT_TOOLS.includes(message.toolName) ? message.args : undefined,
    result: {
      success: result.success,
      error: result.error,
      description: result.description,
      diagnostics: Array.isArray(result.diagnostics)
        ? result.diagnostics
        : undefined,
    },
    persisted: true,
  };
}

module.exports = {
  sanitizeConversationMessage,
};
