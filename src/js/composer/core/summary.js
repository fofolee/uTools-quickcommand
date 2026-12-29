import { fileActionName } from "../fileActions.js";
import { walk, results } from "./document.js";

export function outputNames(list) {
  const names = new Map();
  for (const n of walk(list)) {
    for (const p of results(n)) names.set(p.id, n.label + " · " + p.label);
    for (const p of [n.item, n.index, n.error]) if (p) names.set(p.id, p.label);
  }
  return names;
}
function preview(input, names) {
  if (input == null || input.type === "omit") return "";
  if (input.type === "template")
    return input.parts
      .map((x) => (typeof x === "string" ? x : "【" + preview(x, names) + "】"))
      .join("");
  if (input.binding) return preview(input.binding, names);
  if (input.type === "reference")
    return (
      (names.get(input.source) || "上游输出") +
      (input.path ? "." + input.path : "")
    );
  if (
    input.__varInputVal__ ||
    ["literal", "expression", "array", "object"].includes(input.type)
  )
    return preview(input.value, names);
  if (Array.isArray(input))
    return input
      .map((v) => preview(v, names))
      .filter(Boolean)
      .slice(0, 3)
      .join(", ");
  if (typeof input === "object")
    return Object.entries(input)
      .filter(
        ([key]) => !/password|token|secret|apiKey|authorization/i.test(key)
      )
      .map(([k, v]) => {
        const text = preview(v, names);
        return text ? k + ": " + text : "";
      })
      .filter(Boolean)
      .slice(0, 3)
      .join(" · ");
  return String(input).trim().slice(0, 140);
}
export function describeNode(n, names = new Map(), operation, commands = {}) {
  const show = (v) => preview(v, names);
  if (typeof n.note === "string" && n.note.trim()) return n.note;
  if (n.kind === "repeat")
    return {
      count:
        "执行 " + (n.count.type === "literal" ? n.count.value : "指定") + " 次",
      array: "逐项遍历列表",
      object: "逐项遍历对象",
      while: "按条件执行",
      range: "按区间执行",
    }[n.mode];
  if (n.kind === "branch") {
    const t = n.sections[0].test;

    return t
      ? [
          show(t.left),
          { truthy: "为真", falsy: "为假", empty: "为空", nonempty: "不为空" }[
            t.operator
          ] || t.operator,
          ...(["truthy", "falsy", "empty", "nonempty"].includes(t.operator)
            ? []
            : [show(t.right)]),
        ].join(" ")
      : "";
  }
  if (n.sections) return n.sections.map((s) => s.label).join(" / ");

  if (n.kind === "task") {
    const inputs = n.inputs || [];
    if (n.op === "quickcomposer.invoke") {
      const key = inputs[0]?.value;
      return [commands[key]?.features?.explain || "已有命令", show(inputs[1])]
        .filter(Boolean)
        .join(" · ");
    }
    return (
      [operation, ...inputs.map(show).filter(Boolean).slice(0, 3)]
        .filter(Boolean)
        .join(" · ") || "点击设置"
    );
  }
  if (n.kind === "extension") {
    const args = n.settings?.argvs;
    if (args?.goto)
      return [
        "访问",
        show(args.goto.url),
        args.operations?.length ? args.operations.length + " 个操作" : "",
      ]
        .filter(Boolean)
        .join(" · ");
    if (args?.url)
      return [args.method, show(args.url)].filter(Boolean).join(" · ");
    if (args?.filePath)
      return [
        fileActionName(args.operation),
        show(args.filePath),
        show(args.newPath),
      ]
        .filter(Boolean)
        .join(" · ");
    return (
      show(
        args?.content?.prompt ??
          args?.command ??
          args?.code ??
          args?.script ??
          args?.text ??
          args?.content
      ) ||
      n.settings?.summary ||
      (Array.isArray(args) ? show(args) : "") ||
      "点击设置"
    );
  }
  return show(n.input) || show(n.bindings) || show(n.script) || "点击设置";
}
