// Every section owns a sequence. Control nodes own whole sections, never syntax fragments.
export const id = () =>
  "n" +
  Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) =>
    n.toString(36)
  ).join("");
export const copy = (value) => JSON.parse(JSON.stringify(value));
export const literal = (value) => ({ type: "literal", value });
export const expression = (value) => ({ type: "expression", value });
export const reference = (source, path = "") => ({
  type: "reference",
  source,
  path,
});
export const section = (label, nodes = []) => ({ id: id(), label, nodes });
export const flow = (name = "main", label = "主流程") => ({
  version: 2,
  id: name === "main" ? "main" : id(),
  name,
  label,
  params: [],
  locals: [],
  nodes: [],
});
export function port(label = "结果", name) {
  const key = id();
  return { id: key, label, symbol: name || "v_" + key };
}
export function node(kind, label, options = {}) {
  return { id: id(), kind, label, ...options };
}
export function condition() {
  return { left: literal(true), operator: "truthy", right: literal("") };
}
export function control(kind) {
  switch (kind) {
    case "branch":
      return node(kind, "条件分支", {
        sections: [{ ...section("满足"), test: condition() }, section("否则")],
      });
    case "repeat":
      return node(kind, "循环", {
        mode: "count",
        count: literal(3),
        index: port("当前序号"),
        item: port("当前项"),
        limit: 1000,
        test: condition(),
        source: literal([]),
        sections: [section("循环体")],
      });
    case "switch":
      return node(kind, "多路选择", {
        input: literal(""),
        sections: [
          { ...section("选项 1"), match: literal("A") },
          section("其他"),
        ],
      });
    case "guard":
      return node(kind, "异常处理", {
        error: port("异常信息"),
        sections: ["尝试", "捕获", "最终"].map((name, i) => ({
          ...section(name),
          role: ["try", "catch", "finally"][i],
        })),
      });
    case "set":
      return node(kind, "设置变量", { input: literal(""), output: port() });
    case "log":
      return node(kind, "显示消息", { input: literal("") });
    case "return":
      return node(kind, "返回结果", { input: literal("") });
    case "code":
      return node(kind, "JavaScript", { script: "" });
    case "break":
      return node(kind, "跳出循环");
    case "continue":
      return node(kind, "下一轮");
    default:
      throw Error("未知节点类型 " + kind);
  }
}
export function* walk(list) {
  for (const n of list) {
    yield n;
    for (const s of n.sections || []) yield* walk(s.nodes);
  }
}
export const results = (n) => [n.output, ...(n.fields || [])].filter(Boolean);
export function scope(flow, path, before, globals = []) {
  const list = [...globals, ...flow.params, ...flow.locals];
  let group = flow;
  for (const part of [...path, { node: before }]) {
    for (const n of group.nodes) {
      if (n.id === part.node) {
        if (part.section) {
          group = n.sections.find((s) => s.id === part.section);
          if (n.kind === "repeat") {
            list.push(n.index);
            if (["object", "array"].includes(n.mode)) list.push(n.item);
          }
          if (group?.role === "catch") list.push(n.error);
        }
        break;
      }
      if (!n.disabled && n.wait !== "callback")
        for (const p of results(n)) list.push({ ...p, owner: n.label });
    }
  }
  return list;
}
export function cloneNode(original) {
  const cloned = copy(original),
    mapping = new Map();
  function renew(obj) {
    const old = obj.id;
    obj.id = id();
    mapping.set(old, obj.id);
    if (obj.symbol) obj.symbol = "v_" + obj.id;
  }
  for (const n of walk([cloned])) {
    renew(n);
    for (const s of n.sections || []) renew(s);
    for (const p of [...results(n), n.index, n.item, n.error]) if (p) renew(p);
  }
  function relink(obj) {
    if (!obj || typeof obj !== "object") return;
    if (obj.type === "reference" && mapping.has(obj.source))
      obj.source = mapping.get(obj.source);
    Object.values(obj).forEach(relink);
  }
  relink(cloned);
  return cloned;
}
export const hostPorts = ["payload", "type"].map((key) => ({
  id: "enter." + key,
  symbol: "quickcommand.enterData." + key,
  label: key === "payload" ? "匹配内容" : "匹配模式",
  owner: "uTools",
}));

// Keep persistent ids independent of the identifiers exposed in JavaScript.
export function namePorts(flow) {
  const used = new Set([...flow.params, ...flow.locals].map((p) => p.symbol));
  const pending = [];
  for (const n of walk(flow.nodes)) {
    for (const [p, prefix] of [
      [n.index, "index"],
      [n.item, "item"],
      [n.error, "error"],
      ...results(n).map((p) => [p, "result"]),
    ]) {
      if (!p) continue;
      if (p.symbol === "v_" + p.id) pending.push([p, prefix]);
      else used.add(p.symbol);
    }
  }
  for (const [p, prefix] of pending) {
    let i = 1;
    while (used.has(prefix + i)) i++;
    p.symbol = prefix + i;
    used.add(p.symbol);
  }
}
