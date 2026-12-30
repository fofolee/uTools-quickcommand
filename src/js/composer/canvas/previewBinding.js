import { fieldValue } from "../core/ast.js";
import { walk } from "../core/document.js";

// 只供编辑器读取候选项。运行流程仍使用原始绑定，不求值脚本或执行上游。
export function previewBinding(input, flow, sources, values) {
  if (input?.type === "literal")
    return {
      text: typeof input.value === "string" ? input.value.trim() : "",
      historical: false,
    };
  const ports = new Map(sources.map((p) => [p.id, p]));
  const bindings = new Map();
  for (const p of flow.locals)
    if (!p.password && p.initial) bindings.set(p.id, p.initial);
  for (const n of walk(flow.nodes)) {
    if (n.disabled) continue;
    if (n.writeTo) bindings.delete(n.writeTo);
    if (n.kind === "set" && n.output) bindings.set(n.output.id, n.input);
  }
  const visiting = new Set();
  let historical = false;
  function read(v) {
    if (v?.type === "literal") return v.value;
    if (v?.type === "template")
      return v.parts
        .map((part) => {
          if (typeof part === "string") return part;
          const value = read(part);
          if (value === undefined || typeof value === "object") throw Error();
          return String(value);
        })
        .join("");
    if (v?.type !== "reference") return;
    const id = v.source,
      port = ports.get(id);
    if (!port || port.password || visiting.has(id)) throw Error();
    visiting.add(id);
    let data;
    if (
      bindings.has(id) &&
      ["literal", "template", "reference"].includes(bindings.get(id).type)
    ) {
      data = read(bindings.get(id));
    } else if (values.has(id)) {
      historical = true;
      data = values.get(id);
    } else throw Error();
    visiting.delete(id);
    const value = fieldValue(data, v.path) ?? v.fallback;
    if (typeof value === "string" && /〈.*〉/.test(value)) throw Error();
    return value;
  }
  try {
    const value = read(input);
    if (typeof value === "string" && value.trim())
      return { text: value.trim(), historical };
  } catch {
    // 引用失效、字段路径无效或受保护数据都不能作为读取目标。
  }
  return { text: "", historical: false };
}
