import { reference } from "./document.js";

// 仅列出首个参数是待处理数据的简单操作，新增操作默认不自动绑定。
const autoInput = new Set([
  "quickcomposer.data.type.get",
  "quickcomposer.data.string.trim",
  "quickcomposer.data.string.split",
  "quickcomposer.data.array.length",
  "quickcomposer.data.array.at",
  "quickcomposer.data.array.filter",
  "quickcomposer.data.array.find",
  "quickcomposer.data.array.map",
  "quickcomposer.data.array.sort",
  "quickcomposer.data.array.join",
  "quickcomposer.data.object.get",
  "quickcomposer.data.object.project",
]);

export function connectInput(n, previous) {
  if (!previous?.output || previous.disabled || previous.wait === "callback")
    return;
  if (
    n.op === "quickcommand.classifyAI" ||
    n.kind === "set" ||
    n.kind === "log" ||
    (n.kind === "code" && n.input)
  )
    n.input = reference(previous.output.id);
  else if (n.kind === "task" && autoInput.has(n.op))
    n.inputs[0] = reference(previous.output.id);
}
