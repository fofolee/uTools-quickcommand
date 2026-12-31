import * as t from "@babel/types";
import { walk } from "./document.js";
import { expr, print } from "./ast.js";
import { newVarInputVal, isVarInputVal } from "../varInputValManager.js";

export const roles = [
  { label: "无预设", value: "" },
  { label: "翻译", value: "translate" },
  { label: "总结", value: "summarize" },
  { label: "润色", value: "polish" },
  { label: "扩写", value: "expand" },
  { label: "生成 Shell 命令", value: "shell" },
];

const field = (v) => (isVarInputVal(v) ? v : newVarInputVal("str", v ?? ""));

// 旧版 role 也允许直接写系统指令。仅做显示转换，打开节点不改原脚本。
export function aiForm(args, code) {
  if (!args && code) {
    try {
      const call = expr(code.trim().replace(/;$/, ""));
      if (
        t.isCallExpression(call) &&
        print(call.callee) === "quickcommand.askAI"
      )
        args = parseAI(call.arguments);
    } catch {
      // 不完整的旧脚本原样保留，直到用户编辑。
    }
  }
  args ||= {};
  const content = { ...args.content };
  content.role ??= content.presetPrompt;
  delete content.presetPrompt;
  if (
    typeof content.role === "string" &&
    content.role &&
    !roles.some((r) => r.value === content.role) &&
    !content.system
  ) {
    content.system = content.role;
    delete content.role;
  }
  content.prompt = field(content.prompt);
  content.system = field(content.system);
  if (content.images) content.images = content.images.map(field);
  return { ...args, apiConfig: modelRef(args.apiConfig), content };
}

function modelRef(config, ids) {
  const id = config?.configId;
  return (typeof id === "string" || typeof id === "number") &&
    id !== "" &&
    (!ids || ids.has(String(id)))
    ? { configId: id }
    : {};
}

// 旧版和画布版各自保存了表单与执行代码。加载时同步清理，分享直接使用命令本身。
export function normalizeAINode(n, ids) {
  if (n.op === "quickcommand.classifyAI") {
    n.modelId = modelRef({ configId: n.modelId }, ids).configId ?? "";
    return;
  }
  if (n.op === "quickcommand.locateAI" && n.inputs?.[3]?.type === "literal") {
    n.inputs[3].value =
      modelRef({ configId: n.inputs[3].value }, ids).configId ?? "";
    return;
  }
  if (
    n.op !== "quickcommand.askAI" &&
    n.value !== "quickcommand.askAI" &&
    n.component !== "AskAIEditor"
  )
    return;
  const form = n.settings || n;
  const key = n.op ? "expression" : "code";
  const args = form.argvs && { ...form.argvs };
  if (args) {
    form.argvs = args;
    if (args.apiConfig?.apiToken || args.apiConfig?.apiKey) delete form.summary;
    args.apiConfig = modelRef(args.apiConfig, ids);
    if (/^\s*\(*\s*\{/.test(args.configInput?.value)) delete args.configInput;
  }
  if (!n[key]) return;
  try {
    const source = n[key];
    const call = expr(source.trimEnd().replace(/;$/, ""));
    const config = (t.isAwaitExpression(call) ? call.argument : call)
      .arguments?.[1];
    if (!t.isObjectExpression(config)) return;
    const id = properties(config)?.get("configId")?.value;
    const ref = modelRef({ configId: id }, ids);
    if (args) args.apiConfig = ref;
    if (config.properties.length === Object.keys(ref).length) return;
    n[key] =
      source.slice(0, config.start) +
      JSON.stringify(ref) +
      source.slice(config.end);
    delete form.summary;
  } catch {
    // 无法解析的旧节点不能保留可能含密钥的原表达式。
    n[key] = args?.content ? aiCode(args) : "";
  }
}

export function normalizeAICommand(command, ids) {
  if (
    !["quickcomposer", "quickcompose"].includes(command.program) ||
    !Array.isArray(command.flows)
  )
    return;
  for (const flow of command.flows) {
    const nodes = flow?.nodes || flow?.commands;
    if (Array.isArray(nodes))
      for (const node of walk(nodes)) normalizeAINode(node, ids);
  }
  // 编排执行时从 flows 编译，旧的脚本缓存可能还带有完整配置。
  if (command.cmd?.includes("askAI")) delete command.cmd;
}

function encode(v) {
  if (isVarInputVal(v))
    return v.isString
      ? JSON.stringify(v.value)
      : "(" + (v.value.trim() || "undefined") + ")";
  if (Array.isArray(v)) return "[" + v.map(encode).join(", ") + "]";
  if (v && typeof v === "object")
    return (
      "{" +
      Object.entries(v)
        .map(([k, x]) => JSON.stringify(k) + ": " + encode(x))
        .join(", ") +
      "}"
    );
  return JSON.stringify(v);
}

export function aiCode(args) {
  const content = { ...args.content };
  if (!content.role) delete content.role;
  if (
    !content.system ||
    (isVarInputVal(content.system) && !content.system.value)
  )
    delete content.system;
  const config = args.configInput
    ? encode(args.configInput)
    : JSON.stringify(modelRef(args.apiConfig));
  const options = args.options ? ", " + encode(args.options) : "";
  return (
    "quickcommand.askAI(" + encode(content) + ", " + config + options + ")"
  );
}

// 只还原可无损编辑的调用。展开、计算键等复杂写法保留在脚本中。
function properties(x) {
  if (!t.isObjectExpression(x)) return;
  const fields = new Map();
  for (const p of x.properties) {
    if (!t.isObjectProperty(p) || p.computed) return;
    const key = p.key.name ?? p.key.value;
    if (typeof key !== "string" || key === "__proto__" || fields.has(key))
      return;
    fields.set(key, p.value);
  }
  return fields;
}

export function parseAI([body, config, options, extra], read) {
  const fields = properties(body);
  if (extra || !fields?.has("prompt")) return;
  const input = (x) => {
    if (t.isStringLiteral(x)) return field(x.value);
    const v = newVarInputVal("var", print(x));
    const b = read?.(x);
    if (b?.type === "reference") v.binding = b;
    return v;
  };
  const content = {};
  for (const [key, x] of fields) {
    if (key === "images") {
      if (
        !t.isArrayExpression(x) ||
        x.elements.some((e) => !e || t.isSpreadElement(e))
      )
        return;
      content.images = x.elements.map(input);
    } else if (["role", "presetPrompt"].includes(key) && t.isStringLiteral(x))
      content[key] = x.value;
    else content[key] = input(x);
  }
  const args = { content, apiConfig: {} };
  if (t.isObjectExpression(config)) {
    args.apiConfig = modelRef({
      configId: properties(config)?.get("configId")?.value,
    });
  } else if (config && !t.isNullLiteral(config))
    args.configInput = input(config);
  if (options) {
    const entries = properties(options);
    if (!entries) return;
    args.options = Object.fromEntries(
      [...entries].map(([k, v]) => [
        k,
        t.isBooleanLiteral(v) ? v.value : input(v),
      ])
    );
  }
  return args;
}
