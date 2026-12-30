import { normalizeAINode } from "./askAI.js";
import {
  flow,
  section,
  port,
  control,
  expression,
  literal,
  node,
  copy,
  walk,
  reference,
  hostPorts,
} from "./document.js";
import { expr, omitted, program, print } from "./ast.js";

export function fromOption(v) {
  if (v?.__varInputVal__ && v.binding)
    return v.binding.type === "literal"
      ? { ...v.binding, wrapped: true }
      : v.binding;
  if (v?.__varInputVal__)
    return {
      ...(v.isString ? literal(v.value) : expression(v.value)),
      wrapped: true,
    };
  if (Array.isArray(v)) return { type: "array", value: v.map(fromOption) };
  if (v && typeof v === "object")
    return {
      type: "object",
      value: Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, fromOption(x)])
      ),
    };
  return literal(v);
}
export function toOption(v, wrap = false) {
  if (
    ["reference", "template"].includes(v.type) ||
    (v.wrapped && v.type === "literal" && typeof v.value !== "string")
  )
    return { __varInputVal__: true, isString: false, value: "", binding: v };
  if (v.type === "object")
    return Object.fromEntries(
      Object.entries(v.value).map(([k, x]) => [k, toOption(x)])
    );
  if (v.type === "array") return v.value.map((x) => toOption(x));
  if (v.type === "expression" || v.wrapped || wrap)
    return {
      __varInputVal__: true,
      value: v.value,
      isString: v.type === "literal",
    };
  return v.value;
}
const binding = (s, known) =>
  known.has(s) ? reference(known.get(s)) : expression(String(s));

// Old form editors kept blank rows in argvs even when the generated call
// omitted them. Only prune blanks proven absent from a static object literal.
function restoreOptions(input, arg) {
  if (input?.type === "array" && arg?.type === "ArrayExpression") {
    if (input.value.length === arg.elements.length)
      input.value.forEach((v, i) => restoreOptions(v, arg.elements[i]));
    return;
  }
  if (input?.type !== "object" || arg?.type !== "ObjectExpression") return;
  const fields = new Map();
  for (const p of arg.properties) {
    if (p.type !== "ObjectProperty" || p.computed) return;
    fields.set(String(p.key.name ?? p.key.value), p.value);
  }
  for (const [key, v] of Object.entries(input.value)) {
    if (fields.has(key)) restoreOptions(v, fields.get(key));
    else if (v.type === "literal" && (v.value === "" || v.value == null))
      delete input.value[key];
  }
}

export function legacyNodes(commands, find = () => {}, known = new Map()) {
  const root = [];
  const stack = [];
  let list = root;
  for (const c of commands) {
    const a = c.argvs || {},
      type = c.commandType,
      top = stack.at(-1);
    const common = {
      ...(c.id ? { id: c.id } : {}),
      ...(c.position ? { position: c.position } : {}),
      disabled: !!c.disabled,
      note: c.userComments,
    };
    if (c.chainId && type) {
      if (type === "break" || type === "continue") {
        list.push({ ...control(type), ...common });
        continue;
      }
      if (top && top.key === c.chainId) {
        if (type === "end") {
          list = stack.pop().parent;
          continue;
        }
        const s = section(
          {
            "else if": "其他条件",
            else: "否则",
            catch: "捕获",
            finally: "最终",
            case: "匹配",
            default: "其他",
          }[type] || type
        );
        if (type === "else if")
          s.test = { operator: "truthy", left: binding(a.condition, known) };
        if (type === "catch") {
          s.role = type;
          top.n.error.symbol = a.errorVar || "error";
        }
        if (type === "finally") s.role = type;
        if (type === "case") s.match = binding(a.value, known);
        if (["case", "default"].includes(type)) s.fallthrough = true;
        top.n.sections.push(s);
        list = s.nodes;
        continue;
      }
      const kind = {
        if: "branch",
        loop: "repeat",
        forEach: "repeat",
        forIn: "repeat",
        while: "repeat",
        switch: "switch",
        try: "guard",
      }[type];
      if (!kind) throw Error("旧编排结构不完整：" + type);
      const n = { ...control(kind), ...common };
      n.sections = kind === "switch" ? [] : n.sections.slice(0, 1);
      if (type === "if" || type === "while") {
        const test = {
          operator: "truthy",
          left: binding(a.condition ?? "true", known),
        };
        if (type === "if") n.sections[0].test = test;
        else Object.assign(n, { mode: "while", unbounded: true, test });
      }
      if (type === "switch") n.input = binding(a.expression, known);
      if (type === "loop")
        Object.assign(n, {
          mode: "range",
          start: binding(a.startValue ?? 0, known),
          end: binding(a.endValue ?? 10, known),
          step: binding(a.stepValue ?? 1, known),
        });
      if (type === "forEach" || type === "forIn") {
        n.mode = type === "forEach" ? "array" : "object";
        n.source = binding(a.arrayVar ?? a.objectVar, known);
        n.item.symbol = a.itemVar || a.valueVar || "item";
      }
      if (kind === "repeat") n.index.symbol = a.indexVar || a.keyVar || "i";
      stack.push({ parent: list, key: c.chainId, n });
      list.push(n);
      list = n.sections[0]?.nodes || [];
      continue;
    }
    const def = find(c.value);
    const label =
      c.label ||
      def?.label ||
      (c.value === "console.log" ? "显示消息" : c.value) ||
      "脚本";
    let n;
    const input = (v) =>
      v?.__varInputVal__ && !v.isString && known.has(v.value)
        ? reference(known.get(v.value))
        : fromOption(v);
    if (c.value === "console.log" && a.length === 1)
      n = node("log", label, { input: input(a[0]) });
    else if (c.call)
      n = node("call", label, {
        target: c.call.id,
        legacyArgs: c.call.inputs.map(fromOption),
      });
    else if (c.value === "injectJs" && !c.outputVariable?.name && !c.asyncMode)
      n = node("code", label, { script: c.code ?? a[0] ?? "" });
    else if (c.value === "return") {
      // Old commands store bare return as a blank expression, distinct from return "".
      let result = null;
      if (a.returnValue !== undefined) {
        const v = input(a.returnValue);
        if (!omitted(v)) result = v;
      } else if (c.code) {
        const statement = program(c.code).body[0];
        if (statement?.type === "ReturnStatement" && statement.argument)
          result = binding(print(statement.argument), known);
      }
      n = node("return", c.label || "返回结果", { input: result });
    } else if (
      def?.component ||
      c.component ||
      !Array.isArray(c.argvs) ||
      def?.isExpression
    ) {
      if (!def && !c.outputVariable && !c.asyncMode)
        n = node("code", label, { script: c.code || "" });
      else
        n = node("extension", label, {
          op: c.value,
          settings: {
            summary: c.summary,
            argvs: c.argvs,
            subCommand: c.subCommand,
          },
          expression: c.code || "",
        });
    } else {
      const inputs = c.argvs.map(input);
      while (
        inputs.length &&
        inputs.at(-1).type === "literal" &&
        inputs.at(-1).value == null
      )
        inputs.pop();
      n = node("task", label, {
        op: c.subCommand || c.value,
        definition: c.value,
        inputs,
      });
      // Some old adapters omitted optional arguments. Keep their exact call until edited.
      if (c.code) {
        try {
          const parsed = expr(c.code);
          if (parsed.type === "CallExpression") {
            if (parsed.arguments.length !== inputs.length) n.original = c.code;
            else
              inputs.forEach((v, i) => restoreOptions(v, parsed.arguments[i]));
          }
        } catch {
          n.original = c.code;
        }
      }
    }
    Object.assign(n, common);
    n.wait = c.asyncMode === "then" ? "callback" : c.asyncMode;
    n.callback = c.callbackFunc;
    if (c.outputVariable?.name)
      n.output = port(c.outputVariable.name, c.outputVariable.name);
    n.fields = Object.entries(c.outputVariable?.details || {})
      .filter(([, name]) => name)
      .map(([path, name]) => ({ ...port(name, name), path }));
    if (!stack.length && !n.disabled && n.wait !== "callback")
      for (const p of [n.output, ...n.fields]) if (p) known.set(p.symbol, p.id);
    list.push(n);
  }
  if (stack.length) throw Error("旧编排缺少结束标记，已保留原数据");
  return root;
}
// 旧版 AI 将表单包装当成普通 JSON 写入了 v2 输入树。只拆解明确的包装，
// 保留内部引用和路径，不把存量字符串解释为可执行脚本。
export function repairInputs(flows) {
  function repair(input) {
    if (!input || typeof input !== "object") return input;
    if (input.type === "array") input.value = input.value.map(repair);
    if (input.type === "template") input.parts = input.parts.map(repair);
    if (input.type === "object") {
      const data = input.value;
      for (const key of Object.keys(data)) data[key] = repair(data[key]);
      if (
        data.__varInputVal__?.type === "literal" &&
        data.__varInputVal__.value === true &&
        data.value &&
        Object.keys(data).every((k) =>
          ["__varInputVal__", "value", "isString"].includes(k)
        )
      ) {
        return data.value.type === "literal"
          ? { ...data.value, wrapped: true }
          : data.value;
      }
    }
    return input;
  }
  for (const f of flows) {
    for (const n of walk(f.nodes || [])) {
      if (n.inputs) n.inputs = n.inputs.map(repair);
      if (n.bindings)
        for (const key of Object.keys(n.bindings))
          n.bindings[key] = repair(n.bindings[key]);
      for (const key of ["input", "count", "source", "start", "end", "step"])
        if (n[key]) n[key] = repair(n[key]);
      for (const part of [n, ...(n.sections || [])]) {
        if (part.test) {
          part.test.left = repair(part.test.left);
          part.test.right = repair(part.test.right);
        }
        if (part.match) part.match = repair(part.match);
        if (part.yield) part.yield = repair(part.yield);
      }
    }
  }
  return flows;
}

export function upgrade(flows, find) {
  if (!flows?.length) return [flow()];
  const result = flows.map((f, i) => {
    if (f.version === 2) return copy(f);
    const out = flow(i === 0 ? "main" : f.name, f.label || f.name);
    if (i && f.id) out.id = f.id;
    // The old generator returned a Promise even for fire-and-forget calls.
    // Keep that contract without awaiting the operation itself.
    if (
      f.async ||
      f.commands?.some((c) => !c.disabled && c.asyncMode === "then")
    )
      out.async = true;
    for (const v of f.customVariables || []) {
      const p = port(v.name, v.name);
      if (v.type === "password") {
        out.locals.push({
          ...p,
          id: v.id || p.id,
          label: v.label || p.label,
          password: true,
        });
      } else if (v.type === "param") out.params.push(p);
      else {
        if (v.value != null && v.value !== "")
          p.initial = expression(String(v.value));
        out.locals.push(p);
      }
    }
    out.nodes = legacyNodes(
      f.commands,
      find,
      new Map(
        [...hostPorts, ...out.params, ...out.locals].map((p) => [
          p.symbol,
          p.id,
        ])
      )
    );
    return out;
  });
  for (const f of result)
    for (const n of walk(f.nodes)) {
      normalizeAINode(n);
      if (n.kind === "call" && n.legacyArgs) {
        const target = result.find((x) => x.id === n.target);
        if (target) {
          n.bindings = Object.fromEntries(
            target.params.map((p, i) => [p.id, n.legacyArgs[i] ?? literal("")])
          );
          delete n.legacyArgs;
        }
      }
    }
  return repairInputs(result);
}
