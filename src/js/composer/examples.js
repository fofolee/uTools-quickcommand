import { copy, id, walk } from "./core/document.js";
import templates from "../../json/composer/index.cjs";

// 模板内的短 ID 只在单个文件中唯一。插入画布时同时更新跨节点引用和子流程参数。
function instantiate(template, flows) {
  const { nodes, child } = copy(template);
  const ids = new Map();
  function renew(value) {
    if (!value) return;
    const previous = value.id;
    value.id = id();
    ids.set(previous, value.id);
    if (value.symbol === "v_" + previous) value.symbol = "v_" + value.id;
  }
  if (child) {
    renew(child);
    child.params.forEach(renew);
    for (
      let i = 2;
      flows.some((f) => f.name === child.name || f.label === child.label);
      i++
    ) {
      child.name = template.child.name + i;
      child.label = template.child.label + " " + i;
    }
  }
  for (const n of walk([...nodes, ...(child?.nodes || [])])) {
    renew(n);
    n.sections?.forEach(renew);
    [n.output, n.item, n.index, n.error].forEach(renew);
    if (child && n.target === template.child.id) {
      n.target = child.id;
      n.label = child.label;
      n.bindings = Object.fromEntries(
        Object.entries(n.bindings).map(([key, v]) => [ids.get(key), v])
      );
    }
  }
  function relink(value) {
    if (!value || typeof value !== "object") return;
    if (value.type === "reference")
      value.source = ids.get(value.source) ?? value.source;
    Object.values(value).forEach(relink);
  }
  relink(nodes);
  relink(child);
  return { nodes, child };
}

function group(label, templates) {
  return {
    label,
    items: templates.map(({ nodes, child, ...meta }) => ({
      ...meta,
      build: (flows = []) => instantiate({ nodes, child }, flows),
    })),
  };
}

export function examplesFor(platform) {
  return [
    group("基础功能", templates.basics),
    group("浏览器自动化", templates.browser),
    group(
      "操作系统自动化",
      templates.system.filter(
        (item) => !item.platform || item.platform === platform
      )
    ),
  ];
}
const host = globalThis.window?.utools;
export const examples = examplesFor(
  host?.isMacOS?.() ? "macOS" : host?.isWindows?.() ? "Windows" : "Linux"
);
