function trimHistory(history, maxCharacters = 24000) {
  const result = [];
  let size = 0;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const message = history[index];
    if (!["user", "assistant"].includes(message.role)) continue;
    const content = String(message.content || "");
    if (size + content.length > maxCharacters) break;
    result.unshift({ role: message.role, content });
    size += content.length;
  }
  return result;
}

function createInitialContext(editorContext, maxCodeLength = 30000) {
  const code = editorContext.code || "";
  const halfLength = Math.floor(maxCodeLength / 2);
  const visibleCode =
    code.length <= maxCodeLength
      ? code
      : `${code.slice(
          0,
          halfLength
        )}\n\n/* 中间内容已省略，请调用 read_code 获取完整代码 */\n\n${code.slice(
          -halfLength
        )}`;
  return {
    ...editorContext,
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

function editorTools(tools = []) {
  return tools.filter(({ function: spec }) =>
    ["qc_api", "qc_get_environment", "qc_run_command"].includes(spec.name)
  );
}

module.exports = {
  editorTools,
  trimHistory,
  createInitialContext,
  findUniqueText,
};
