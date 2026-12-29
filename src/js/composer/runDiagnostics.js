// 复用画布编译器的探针，只保留类型，不传递运行时的输入值或对象属性。
export function runDiagnostics(flows) {
  const nodes = new Map();
  function index(flow, list, sections) {
    for (const n of list) {
      nodes.set(n.id, { flow, sections, label: n.label || n.kind });
      for (const s of n.sections || [])
        index(flow, s.nodes, [...sections, s.id]);
    }
  }
  for (const flow of flows) index(flow.id, flow.nodes || [], []);
  const recent = [];
  const name = "__qcTrace_" + Math.random().toString(36).slice(2);
  let context, progress;
  function bind(runContext, onStart) {
    context = runContext;
    progress = onStart?.(context);
    context?.trackDisposer(() => {
      progress = null;
    });
  }
  function probe(id, event, key, value) {
    // 已发出的异步操作可能在终止后才返回，禁止流程继续进入后续节点。
    if (context?.isAborted) throw Error("运行已终止");
    if (progress && (event === "start" || event === "section")) {
      const { flow, sections } = nodes.get(id);
      progress({
        flow,
        id,
        sections: event === "section" ? [...sections, key] : sections,
      });
    }
    if (event === "start") {
      recent.push({ id, label: nodes.get(id)?.label, inputs: [] });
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
  return { name, probe, recent, bind };
}
