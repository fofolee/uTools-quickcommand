import { walk } from "./core/document";

// 复用画布编译器的探针，只保留类型，不传递运行时的输入值或对象属性。
export function runDiagnostics(flows) {
  const labels = new Map();
  for (const flow of flows)
    for (const n of walk(flow.nodes || [])) labels.set(n.id, n.label || n.kind);
  const recent = [];
  const name = "__qcTrace_" + Math.random().toString(36).slice(2);
  function probe(id, event, key, value) {
    if (event === "start") {
      recent.push({ id, label: labels.get(id), inputs: [] });
      if (recent.length > 8) recent.shift();
    } else if (event === "input" || event === "output") {
      const node = recent.findLast((n) => n.id === id);
      if (node) {
        const type =
          value === null
            ? "null"
            : Array.isArray(value)
            ? "array"
            : typeof value;
        if (event === "input") node.inputs.push(type);
        else node.output = type;
      }
    }
    return value;
  }
  return { name, probe, recent };
}
