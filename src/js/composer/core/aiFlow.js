import {
  publicValue,
  describeValue,
  unwrap,
  validateField,
} from "./aiValues.js";
import {
  copy,
  flow,
  hostPorts,
  literal,
  namePorts,
  port,
  reference,
  scope,
  section,
  walk,
} from "./document.js";
import { normalizeAINode } from "./askAI.js";
import { compile } from "./compile.js";
import { identifier, print, value } from "./ast.js";
import { newVarInputVal } from "../varInputValManager.js";

function visit(flows) {
  const lists = new Map(),
    nodes = new Map();
  function scan(owner, f, path = []) {
    lists.set(owner.id, { list: owner.nodes, f });
    for (const n of owner.nodes) {
      nodes.set(n.id, { n, list: owner.nodes, f, path });
      for (const s of n.sections || [])
        scan(s, f, [...path, { node: n.id, section: s.id }]);
    }
  }
  flows.forEach((f) => scan(f, f));
  return { lists, nodes };
}
function describeTest(rule) {
  return (
    rule && [describeValue(rule.left), rule.operator, describeValue(rule.right)]
  );
}
function input(v, all) {
  if (Array.isArray(v))
    return { type: "array", value: v.map((x) => input(x, all)) };
  if (v === null || typeof v !== "object") return literal(v);
  if (v.$omit === true) return { type: "omit" };
  if (
    (v.type === "reference" && typeof v.source === "string") ||
    (v.type === "template" && Array.isArray(v.parts))
  )
    return input(describeValue(v), all);
  if (v.$ref) {
    const p =
      all.find((p) => p.id === v.$ref || p.symbol === v.$ref) ||
      all.findLast((p) => p.label === v.$ref);
    if (!p) throw Error("找不到变量：" + v.$ref);
    const ref = reference(p.id, v.path);
    if (v.safe) ref.safe = true;
    if (v.fallback !== undefined) ref.fallback = v.fallback;
    return ref;
  }
  if (v.$expr !== undefined) return { type: "expression", value: v.$expr };
  if (v.$parts)
    return {
      type: "template",
      parts: v.$parts.map((x) => (typeof x === "string" ? x : input(x, all))),
    };
  return {
    type: "object",
    value: Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, input(x, all)])
    ),
  };
}

// 专用编辑器同时保存可编辑的表单和由它生成的表达式。模型只能提供表单值。
function mergeForm(base, patch, all, path = "argvs") {
  if (
    patch?.$ref ||
    patch?.$expr !== undefined ||
    patch?.$parts ||
    (base?.__varInputVal__ &&
      patch &&
      typeof patch === "object" &&
      !patch.$omit)
  ) {
    const binding = input(patch, all);
    const code = print(value(binding, new Map(all.map((p) => [p.id, p]))));
    return { ...newVarInputVal("var", code), binding };
  }
  if (patch?.$omit === true) return newVarInputVal("var", "");
  if (base?.__varInputVal__)
    return newVarInputVal(typeof patch === "string" ? "str" : "var", patch);
  if (
    ["boolean", "number"].includes(typeof base) &&
    typeof patch !== typeof base
  )
    throw Error(
      path + " 应为" + (typeof base === "boolean" ? "布尔值" : "数字")
    );
  if (Array.isArray(base) && !Array.isArray(patch))
    throw Error(path + " 应为数组");
  if (Array.isArray(patch))
    return patch.map((x, i) =>
      mergeForm(base?.[i], x, all, path + "[" + i + "]")
    );
  if (!patch || typeof patch !== "object") return patch;
  const result = base && typeof base === "object" ? { ...base } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (["__proto__", "prototype", "constructor"].includes(k))
      throw Error("无效参数名");
    result[k] = mergeForm(result[k], v, all, path + "." + k);
  }
  return result;
}
function test(args, read) {
  if (!Array.isArray(args) && args?.operator && args.left?.type)
    args = describeTest(args);
  if (!Array.isArray(args) || !args.length || args.length > 3)
    throw Error("条件 test 需要数组 [左值, 比较符, 右值]");
  const [left, operator = "truthy", right = ""] = args;
  if (
    ![
      "===",
      "!==",
      "==",
      "!=",
      ">",
      "<",
      ">=",
      "<=",
      "empty",
      "nonempty",
      "truthy",
      "falsy",
    ].includes(operator)
  )
    throw Error("无效的比较符");
  return { left: read(left), operator, right: read(right) };
}

export async function editFlows(
  original,
  changes,
  catalogFor,
  globals = hostPorts
) {
  if (!Array.isArray(changes) || !changes.length)
    throw Error("请提供 changes 操作数组");
  const flows = copy(original);
  let count = 0;
  async function configure(n, spec, f, catalog, depth = 0) {
    if (++count > 300 || depth > 20) throw Error("本次修改过大，请分步编辑");
    const { path } = visit([f]).nodes.get(n.id);
    const all = scope(f, path, n.id, globals),
      read = (v) => input(unwrap(v), all);
    const allowed = [
      "op",
      "label",
      "disabled",
      "note",
      "as",
      "input",
      "script",
      "count",
      "mode",
      "source",
      "test",
      "start",
      "end",
      "step",
      "limit",
      "compare",
      "sections",
      "args",
      "argvs",
    ];
    for (const key of Object.keys(spec))
      if (!allowed.includes(key)) throw Error("未知节点参数：" + key);
    if (spec.script !== undefined && n.kind !== "code")
      throw Error("只有 @code 可设置 script");
    if (spec.label !== undefined) n.label = String(spec.label);
    if (spec.disabled !== undefined) n.disabled = !!spec.disabled;
    if (spec.note !== undefined) n.note = String(spec.note);
    const creatingOutput = spec.as && n.sections && !n.output;
    if (spec.as) {
      if (!n.output && !n.sections) throw Error(n.label + " 没有输出");
      n.output ||= port();
      n.output.label = String(spec.as);
    }
    if (spec.args !== undefined && !["task", "call"].includes(n.kind))
      throw Error(n.label + " 不使用 args，请查询定义");
    if (
      spec.argvs !== undefined &&
      (!spec.argvs ||
        typeof spec.argvs !== "object" ||
        Array.isArray(spec.argvs))
    )
      throw Error(n.label + " 的 argvs 应为对象");
    if (n.kind === "task" && (spec.args !== undefined || spec.op)) {
      const schema = catalog.fields(n);
      const args = spec.args === undefined ? [] : spec.args;
      if (!Array.isArray(args) || args.length > schema.length)
        throw Error(n.label + " 的参数数量不正确");
      if (spec.args !== undefined) delete n.original;
      schema.forEach((field, i) => {
        if (i >= args.length && !field.required) return;
        const raw =
          i < args.length ? unwrap(args[i]) : describeValue(n.inputs[i]);
        validateField(
          field,
          raw,
          n.label + " args[" + i + "] " + (field.label || "")
        );
        if (i >= args.length) return;
        const v = input(raw, all);
        if (field.component === "VariableInput" && v.type === "literal")
          v.wrapped = true;
        n.inputs[i] = v;
      });
    } else if (n.kind === "call") {
      const target = flows.find((x) => x.id === n.target);
      if (!target || target === f)
        throw Error("子流程不存在或不能调用当前流程");
      if (
        spec.args !== undefined &&
        (!Array.isArray(spec.args) || spec.args.length > target.params.length)
      )
        throw Error("子流程参数数量错误");
      spec.args?.forEach((v, i) => {
        n.bindings[target.params[i].id] = read(v);
      });
    } else if (
      n.kind === "extension" &&
      (spec.argvs !== undefined || !n.expression)
    ) {
      const defaults = (await catalog.form(n)).defaultArgvs;
      const argvs = mergeForm(
        { ...defaults, ...n.settings.argvs },
        unwrap(spec.argvs || {}),
        all
      );
      const form = await catalog.form(n, argvs);
      const code = form.generateCode(argvs);
      if (!code) throw Error("请补全表单：" + n.label);
      n.settings = { ...n.settings, argvs, summary: form.getSummary?.(argvs) };
      n.expression = code;
      normalizeAINode(n);
    }
    if (spec.test && n.kind !== "repeat")
      throw Error("分支条件请写在 sections 内");
    if (spec.argvs !== undefined && n.kind !== "extension")
      throw Error(n.label + " 不使用 argvs");
    for (const k of ["input", "count", "source", "start", "end", "step"]) {
      if (spec[k] !== undefined) {
        if (
          !(k in n) &&
          !(n.kind === "repeat" && ["start", "end", "step"].includes(k)) &&
          !(n.kind === "code" && k === "input")
        )
          throw Error(n.label + " 不支持 " + k);
        n[k] = read(spec[k]);
      }
    }
    if (n.kind === "code" && spec.script !== undefined)
      n.script = String(spec.script);
    if (n.kind === "repeat") {
      if (spec.mode !== undefined) n.mode = spec.mode;
      if (!["count", "array", "object", "range", "while"].includes(n.mode))
        throw Error("循环模式无效");
      if (spec.test) n.test = test(spec.test, read);
      if (spec.limit !== undefined) n.limit = spec.limit;
      if (spec.compare) n.compare = spec.compare;
    }
    namePorts(f);
    if (spec.sections) {
      if (!n.sections || !Array.isArray(spec.sections) || !spec.sections.length)
        throw Error("分区格式有误");
      if (
        !["branch", "switch"].includes(n.kind) &&
        spec.sections.length > n.sections.length
      )
        throw Error("分区过多");
      if (["branch", "switch"].includes(n.kind)) {
        const last = n.sections.at(-1);
        const key = n.kind === "branch" ? "test" : "match";
        if (!last[key] && spec.sections.length > n.sections.length)
          while (n.sections.length < spec.sections.length)
            n.sections.splice(-1, 0, section("分区 " + n.sections.length));
      }
      const edited = new Set();
      for (const [position, part] of spec.sections.entries()) {
        const i =
          part.id === undefined
            ? position
            : n.sections.findIndex((s) => s.id === part.id);
        if (i < 0 || edited.has(i))
          throw Error("分区 ID 无效或重复，请重新读取节点");
        edited.add(i);
        const s = (n.sections[i] ||= section(part.label || "分区 " + (i + 1)));
        if (part.label) s.label = String(part.label);
        if (part.test) s.test = test(part.test, read);
        if (part.match !== undefined) s.match = read(part.match);
        if (
          i < n.sections.length - 1 &&
          ((n.kind === "branch" && !s.test) ||
            (n.kind === "switch" && !s.match))
        )
          throw Error("请指定分支条件或匹配值");
        if (part.nodes) {
          if (!Array.isArray(part.nodes)) throw Error("nodes 应为数组");
          s.nodes = [];
          for (const child of part.nodes)
            await insert(child, s.nodes, f, catalog, depth + 1);
        }
        if (part.yield !== undefined && !n.output)
          throw Error(n.label + " 使用 yield 时，请在节点上设置 as 命名输出");
        if (part.yield !== undefined)
          s.yield = input(
            unwrap(part.yield),
            scope(f, [...path, { node: n.id, section: s.id }], null, globals)
          );
      }
    }
    if (creatingOutput && !n.sections.some((s) => s.yield))
      throw Error(
        n.label +
          " 设置了 as，但没有指定分区输出。请在 sections 中用 yield 指定返回值"
      );
  }
  async function insert(spec, list, f, catalog, depth, index = list.length) {
    if (!spec?.op) throw Error("插入节点需要 node.op");
    const n = catalog.create(spec.op);
    if (spec.op === "quickcommand.classifyAI" && Array.isArray(spec.sections)) {
      // 创建时用指定分类替换示例，始终保留兜底出口。更新时保留原分支及其节点。
      const categories = spec.sections.filter((s) => s.match !== undefined);
      if (
        !categories.length ||
        categories.some((s, i) => s !== spec.sections[i])
      )
        throw Error("请为每个分类填写 match 描述，仅最后的其他分支可省略");
      n.sections = categories.map((_, i) => section("分类 " + (i + 1)));
      n.sections.push(section("其他"));
    }
    list.splice(index, 0, n);
    await configure(n, spec, f, catalog, depth);
  }
  for (const change of changes) {
    const { action, id, parent = "main", index } = change;
    const node =
      change.label === undefined
        ? change.node
        : { label: change.label, ...change.node };
    if (action === "add_flow") {
      identifier(change.name);
      if (flows.some((f) => f.name === change.name)) throw Error("流程已存在");
      const f = flow(change.name, change.label || change.name);
      f.params = (change.params || []).map((label, i) =>
        port(String(label), "arg" + (i + 1))
      );
      flows.push(f);
      continue;
    }
    const { lists, nodes } = visit(flows),
      found = nodes.get(id),
      dest = lists.get(parent);
    const catalog = catalogFor(flows);
    if (action !== "insert" && !found)
      throw Error("节点不存在，请重新读取画布");
    if (action === "patch_script") {
      const { oldText, newText } = change;
      if (
        found.n.kind !== "code" ||
        typeof oldText !== "string" ||
        !oldText ||
        typeof newText !== "string"
      )
        throw Error(
          "patch_script 需要 @code 节点及非空 oldText、字符串 newText"
        );
      const script = found.n.script || "";
      if (
        !script.includes(oldText) ||
        script.indexOf(oldText) !== script.lastIndexOf(oldText)
      )
        throw Error("脚本原文不存在或不唯一，请按 id 读取该节点，扩大匹配片段");
      found.n.script = script.replace(oldText, () => newText);
    } else if (action === "update") {
      if (!node || typeof node !== "object" || Array.isArray(node))
        throw Error(
          '更新节点需要 node 对象，例如 {"action":"update","id":"...","node":{"label":"新名称"}}'
        );
      if (node.op && node.op !== operation(found.n))
        throw Error("更改操作类型请删除再插入");
      await configure(found.n, node, found.f, catalog);
    } else if (
      action === "remove" ||
      action === "move" ||
      action === "insert"
    ) {
      if (action !== "insert")
        found.list.splice(found.list.indexOf(found.n), 1);
      if (action === "remove") continue;
      if (!dest || !visit(flows).lists.has(parent))
        throw Error("无效的目标流程或分区");
      if (
        index !== undefined &&
        (!Number.isInteger(index) || index < 0 || index > dest.list.length)
      )
        throw Error("插入位置越界");
      if (action === "move") {
        if (found.f !== dest.f) throw Error("请在同一流程内移动节点");
        dest.list.splice(index ?? dest.list.length, 0, found.n);
      } else await insert(node, dest.list, dest.f, catalog, 0, index);
    } else throw Error("未知编辑操作：" + action);
  }
  const done = new Set();
  function verify(f, stack = new Set()) {
    if (done.has(f.id)) return;
    if (stack.has(f.id)) throw Error("子流程不能循环调用");
    stack.add(f.id);
    for (const n of walk(f.nodes))
      if (n.kind === "call") {
        const target = flows.find((x) => x.id === n.target);
        if (target) verify(target, stack);
      }
    stack.delete(f.id);
    done.add(f.id);
  }
  for (const f of flows) verify(f);
  flows.forEach(namePorts);
  compile(flows);
  return flows;
}

const operation = (n) => n.op || (n.target ? "#" + n.target : "@" + n.kind);
export function readCanvas(flows, { id } = {}) {
  if (id) {
    const n = visit(flows).nodes.get(id)?.n;
    if (!n) throw Error("找不到节点");
    const data = {
      id: n.id,
      op: operation(n),
      label: n.label,
      disabled: n.disabled,
      note: n.note,
      as: n.output?.label,
      output: n.output,
    };
    for (const key of ["input", "count", "source", "start", "end", "step"])
      if (n[key] !== undefined) data[key] = describeValue(n[key]);
    for (const key of [
      "script",
      "mode",
      "compare",
      "limit",
      "index",
      "item",
      "error",
    ])
      if (n[key] !== undefined) data[key] = n[key];
    if (n.test) data.test = describeTest(n.test);
    if (n.inputs) data.args = n.inputs.map(describeValue);
    if (n.kind === "call")
      data.args = flows
        .find((f) => f.id === n.target)
        ?.params.map((p) => describeValue(n.bindings?.[p.id]));
    if (n.settings) data.argvs = publicValue(n.settings.argvs);
    if (n.sections)
      data.sections = n.sections.map((s) => ({
        id: s.id,
        label: s.label,
        test: describeTest(s.test),
        match: describeValue(s.match),
        yield: describeValue(s.yield),
      }));
    return data;
  }
  function outline(nodes) {
    return nodes.map((n) => ({
      id: n.id,
      label: n.label,
      op: operation(n),
      disabled: n.disabled,
      output: n.output,
      index: n.index,
      item: n.item,
      error: n.error,
      sections: n.sections?.map((s) => ({
        id: s.id,
        label: s.label,
        nodes: outline(s.nodes),
      })),
    }));
  }
  return flows.map((f) => ({
    id: f.id,
    label: f.label,
    name: f.name,
    params: f.params,
    locals: f.locals.map(({ initial, ...p }) => p),
    nodes: outline(f.nodes),
  }));
}
