import { publicValue } from "./core/aiValues";
import { create, fields, operations, primitives } from "./catalog";
import { editorForm } from "./cardComponents";
import { copy } from "./core/document";

// 从画布注册表构建查询索引，首页与画布共用。组件自行管理子操作，
// 仅普通节点展开 subCommands。预设和当前子流程随本次草稿动态生成。
// 新增基础控制结构还需在 catalog.primitives、document.control、编译器和
// aiFlow 的读写转换中支持，验证通过 tests/webCanvasAgent.cjs 的全量编译。
function registry(flows) {
  const index = new Map();
  for (const group of [
    { label: "基础与逻辑", commands: primitives },
    ...operations,
    {
      label: "调用子流程",
      commands: flows
        .filter((f) => f.id !== "main")
        .map((f) => ({ value: "#" + f.id, label: f.label })),
    },
  ]) {
    for (const def of group.commands) {
      const add = (op, item) =>
        index.set(op, {
          op,
          label: item.label,
          category: group.label,
          def,
          item,
        });
      add(def.value, def);
      if (!def.component)
        for (const sub of def.subCommands || []) add(sub.value, sub);
      for (const preset of def.presets || [])
        add(def.value + "::" + preset.key, preset);
    }
  }
  return index;
}
// 仅在首次读取编排指南时加载表单。只缓存静态字段名，不带默认值或草稿内容。
let directory;
export function nodeDirectory(detail = "catalog") {
  if (detail !== "catalog") {
    const groups = new Map();
    for (const { category, op, label } of registry([]).values()) {
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(op + " " + label);
    }
    return detail === "namespaces" ? [...groups.keys()].join("、") : groupLines(groups);
  }
  return (directory ||= buildDirectory());
}

async function buildDirectory() {
  const index = registry([]);
  const groups = new Map();
  const rows = await Promise.all([...index.values()].map(async ({ category, label, op }) => {
    let params = "";
    try {
      const detail = await describeNode(index, op, []);
      if (detail.kind === "task") {
        const names = detail.args.map((f, i) =>
          f.label || (f.type === "OptionEditor" ? "选项" : "参数" + (i + 1))
        );
        params = "(" + names.join(",") + ")";
      } else if (detail.kind === "extension") {
        params = "{" + Object.keys(detail.argvs || {}).join(",") + "}";
      } else {
        params = "[" + Object.keys(detail.template).join(",") + "]";
      }
    } catch {
      // 单个表单加载失败时仍保留节点入口，可通过 query_nodes 重试。
    }
    return { category, text: op + params + " " + label };
  }));
  for (const { category, text } of rows) {
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(text);
  }
  return groupLines(groups);
}

function groupLines(groups) {
  return [...groups].map(([category, items]) =>
    category + " → " + items.join("、")
  ).join("\n");
}

function fieldSpec(f) {
  return {
    label: f.label || f.placeholder,
    type: f.component,
    valueType: f.valueType,
    required: f.required,
    layout: f.layout,
    default: f.defaultValue,
    options: Array.isArray(f.options)
      ? f.options.map((o) =>
          typeof o === "object" && o ? { label: o.label, value: o.value } : o
        )
      : f.options,
    multiple: f.multiple,
    min: f.min,
    max: f.max,
    hint: f.hint || f.placeholder,
    columns: f.columns,
  };
}
export async function queryNodes(
  { query = "", op, ops, offset = 0 },
  flows,
  cache = {}
) {
  // 普通编辑不改变节点定义。子流程及其参数的增删会改变可调用节点，需重新建索引。
  const signature = JSON.stringify(flows.map((f) => [f.id, f.label, f.params]));
  if (cache.signature !== signature) {
    cache.signature = signature;
    cache.index = registry(flows);
    cache.definitions = new Map();
  }
  const index = cache.index;
  async function describe(key) {
    if (!cache.definitions.has(key))
      cache.definitions.set(key, describeNode(index, key, flows));
    try {
      return copy(await cache.definitions.get(key));
    } catch (e) {
      cache.definitions.delete(key);
      throw e;
    }
  }
  if (ops?.length) {
    if (!Array.isArray(ops) || ops.length > 12)
      throw Error("ops 每批最多 12 个节点");
    return Promise.all(
      [...new Set(ops)].map(async (key) => {
        try {
          return await describe(key);
        } catch (e) {
          return { op: key, error: e.message };
        }
      })
    );
  }
  if (!op) {
    const search = query.toLowerCase().trim();
    const terms = [...new Set(search.split(/[\s,，、;；]+/).filter(Boolean))];
    const results = [...index.values()]
      .map(({ op, label, category, def, item }) => {
        const keys = [
          op,
          label,
          category,
          def.label,
          def.keywords,
          item.keywords,
        ]
          .filter(Boolean)
          .map((x) => String(x).toLowerCase());
        const score = terms.reduce(
          (sum, term) => sum + Number(keys.some((x) => x.includes(term))),
          0
        );
        return { op, label, category, score };
      })
      .filter((x) => !terms.length || x.score)
      .sort((a, b) => b.score - a.score)
      .map(({ op, label, category }) => ({ op, label, category }));
    return { total: results.length, nodes: results.slice(offset, offset + 40) };
  }
  return describe(op);
}

async function describeNode(index, op, flows) {
  const entry = index.get(op);
  if (!entry) throw Error("节点不存在，请先搜索节点库");
  const { def, item, label } = entry;
  const n = create(op, flows);
  const detail = {
    op,
    label,
    kind: n.kind,
    description: item.hint || def.description,
    output: item.outputs || def.outputs || !!n.output,
  };
  if (n.kind === "task") detail.args = fields(def, n.op).map(fieldSpec);
  else if (n.kind === "extension") {
    // defaultArgvs 是创建节点的真实默认值。嵌套结构、互斥项等难以
    // 由默认值推断的规则，可由表单的 describe() 补充，避免在这里复制表单。
    const form = await editorForm({ ...def, ...n.settings });
    detail.argvs = form.defaultArgvs;
    if (form.describe) Object.assign(detail, form.describe());
  } else if (n.kind === "call")
    detail.args = flows
      .find((f) => f.id === n.target)
      .params.map((p) => p.label);
  else {
    const { id, kind, label, output, index, item, error, ...options } = n;
    if (n.sections) {
      detail.output =
        n.kind === "repeat"
          ? "可选。用 as 命名结果数组，并用 sections[0].yield 指定每轮收集的值。"
          : "可选。用 as 命名结果，并用 sections[i].yield 指定分区返回值。";
    }
    detail.template = JSON.parse(
      JSON.stringify(options, (key, v) => {
        if (key === "id" || key === "role") return undefined;
        if (key === "test") return [v.left, v.operator, v.right];
        return v?.type === "literal" ? v.value : v;
      })
    );
  }
  return copy(publicValue(detail));
}

export function canvasCatalog(flows) {
  const index = registry(flows);
  return {
    create(op) {
      if (!index.has(op)) throw Error("未知节点，请查询节点库：" + op);
      const n = create(op, flows);
      const entry = index.get(op);
      if (!entry.def.useParentDefinition && entry.item !== entry.def)
        n.label = entry.label;
      return n;
    },
    fields(n) {
      return fields(index.get(n.op)?.def || index.get(n.definition)?.def, n.op);
    },
    async form(n, argvs) {
      const def = index.get(n.definition || n.op)?.def;
      if (!def?.component) throw Error("找不到节点表单：" + n.op);
      return editorForm({ ...def, ...n.settings, argvs });
    },
  };
}
