import { fileActionName } from "../fileActions.js";
import { walk, results } from "./document.js";

export const listComparisons = {
  "===": "等于",
  "!==": "不等于",
  ">": "大于",
  "<": "小于",
  ">=": "大于等于",
  "<=": "小于等于",
  includes: "包含",
  startsWith: "开头是",
  endsWith: "结尾是",
  empty: "为空",
  present: "不为空",
};

const comparisons = {
  ...listComparisons,
  truthy: "为真",
  falsy: "为假",
  nonempty: "不为空",
};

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
  if (input.type === "reference" && !input.source) return "待选择来源";
  if (input.type === "reference")
    return (
      (names.get(input.source) || "上游输出") +
      (input.path
        ? (/^(?:\??\.|\[)/.test(input.path) ? "" : ".") + input.path
        : "")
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
          comparisons[t.operator] || t.operator,
          ...(["truthy", "falsy", "empty", "nonempty"].includes(t.operator)
            ? []
            : [show(t.right)]),
        ].join(" ")
      : "";
  }
  if (n.sections) return n.sections.map((s) => s.label).join(" / ");

  if (n.kind === "call") {
    const args = Object.values(n.bindings || {})
      .map(show)
      .filter(Boolean);
    return args.length ? "传入 " + args.join("、") : "调用子流程";
  }
  if (n.op === "quickcommand.locateAI")
    return show(n.inputs[0]) || "描述要定位的元素";
  if (n.kind === "task") {
    const inputs = n.inputs || [];
    if (
      n.op === "quickcomposer.data.array.at" &&
      inputs[1]?.type === "literal"
    ) {
      const index = inputs[1].value;
      if (Number.isInteger(index) && index >= -1)
        return index === -1 ? "取最后一项" : "取第 " + (index + 1) + " 项";
    }
    if (
      n.op === "quickcomposer.data.array.sort" &&
      inputs[1]?.type === "literal"
    ) {
      const order = { asc: "升序", desc: "降序", shuffle: "乱序" }[
        inputs[1].value
      ];
      if (order)
        return [operation, show(inputs[2]), order].filter(Boolean).join(" · ");
    }
    if (
      [
        "quickcomposer.data.array.filter",
        "quickcomposer.data.array.find",
      ].includes(n.op) &&
      inputs[1]?.type === "object"
    ) {
      const rule = inputs[1].value;
      if (rule?.operator?.type === "literal")
        return [
          operation,
          show(rule.field) || "当前项",
          listComparisons[rule.operator.value] || rule.operator.value,
          show(rule.value),
        ]
          .filter(Boolean)
          .join(" ");
    }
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
    if (args?.goto) {
      const steps = (args.operations || []).filter((a) => a.value !== "wait");
      const labels = {
        click: "点击",
        scroll: "滚动",
        scrollContainer: "滚动",
        setValue: "填表",
        check: "勾选",
      };
      const kinds = [
        ...new Set(
          steps.map((a) => labels[a.key] || labels[a.value]).filter(Boolean)
        ),
      ];
      return [
        steps.length && steps.length + " 个动作",
        kinds.join("、"),
        "访问 " + show(args.goto.url),
      ]
        .filter(Boolean)
        .join(" · ");
    }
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
  return show(n.input) || show(n.script) || "点击设置";
}
