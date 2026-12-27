// 工具调用可能在 </think> 前打断流。仅识别消息开头的标记，避免吞掉代码示例。
function splitAssistantText(content = "") {
  const start = /^\s*<think>/.exec(content);
  if (!start) return { answer: content };
  const offset = start[0].length;
  const end = content.indexOf("</think>", offset);
  return {
    thinking: content.slice(offset, end < 0 ? undefined : end).trim(),
    answer: end < 0 ? "" : content.slice(end + 8).trimStart(),
  };
}
module.exports = { splitAssistantText };
