import { newVarInputVal } from "../varInputValManager.js";

function parseBrowser(call, input, text) {
  const operations = [];
  const run = {};
  if (call.arguments.length > 1) return;
  if (call.arguments.length === 1) {
    const arg = call.arguments[0];
    if (arg.type !== "ObjectExpression") return;
    for (const p of arg.properties) {
      if (p.type !== "ObjectProperty" || p.computed) return;
      const key = p.key.name || p.key.value;
      if (p.value.type === "NumericLiteral") run[key] = p.value.value;
      else if (p.value.type === "BooleanLiteral") run[key] = p.value.value;
      else return;
    }
  }
  let link = call.callee.object;
  while (
    link?.type === "CallExpression" &&
    link.callee.type === "MemberExpression" &&
    !link.callee.computed
  ) {
    const method = link.callee.property.name,
      args = link.arguments;
    if (args.some((a) => a.type === "SpreadElement")) return;
    if (
      method === "goto" &&
      args.length === 1 &&
      text(link.callee.object) === "utools.ubrowser"
    ) {
      return { goto: { url: input(args[0]) }, operations, run };
    }
    if (
      method === "scroll" &&
      args.length === 2 &&
      args.every((a) => a.type === "NumericLiteral")
    ) {
      operations.unshift({
        key: "scrollToPosition",
        value: method,
        args: args.map((a) => a.value),
      });
      link = link.callee.object;
      continue;
    }
    if (
      method === "evaluate" &&
      args.length === 4 &&
      text(args[0]) ===
        "(selector, x, y) => document.querySelector(selector).scrollTo(x, y)" &&
      args.slice(2).every((a) => a.type === "NumericLiteral")
    ) {
      operations.unshift({
        key: "scrollContainer",
        value: method,
        args: [input(args[1]), args[2].value, args[3].value],
      });
      link = link.callee.object;
      continue;
    }
    if (!Object.hasOwn({ wait: 1, click: 1, value: 2, check: 2 }, method))
      return;
    if (args.length !== (["value", "check"].includes(method) ? 2 : 1)) return;
    const values = [input(args[0])];
    let key = method;
    if (method === "wait") {
      key = "waitElement";
      if (args[0].type === "NumericLiteral") {
        key = "waitTime";
        values[0] = args[0].value;
      }
    }
    if (method === "check") {
      if (args[1].type !== "BooleanLiteral") return;
      values.push(args[1].value);
    }
    if (method === "value") {
      key = "setValue";
      values.push(input(args[1]));
    }
    operations.unshift({ key, value: method, args: values });
    link = link.callee.object;
  }
}

export function parseAction(call, input, text) {
  const name = text(call.callee);
  if (name.endsWith(".run") && !call.callee.computed) {
    const argvs = parseBrowser(call, input, text);
    if (argvs) return { value: "ubrowser", argvs };
  }
  const args = call.arguments;
  if (
    name === "quickcomposer.simulate.keyboardTap" &&
    args.length === 1 &&
    args[0].type === "ArrayExpression"
  ) {
    const keys = args[0].elements;
    if (!keys.length || keys.some((k) => k?.type !== "StringLiteral")) return;
    const modifiers = {
      control: false,
      alt: false,
      shift: false,
      command: false,
    };
    for (const k of keys.slice(1)) {
      if (!Object.hasOwn(modifiers, k.value)) return;
      modifiers[k.value] = true;
    }
    return {
      value: name,
      argvs: {
        mainKey: keys[0].value,
        modifiers,
        repeatCount: 1,
        repeatInterval: 0,
        keyDelay: 0,
      },
    };
  }
  if (
    name === "quickcomposer.simulate.mouseClick" &&
    args.length === 2 &&
    args[0].type === "StringLiteral" &&
    args[1].type === "ObjectExpression"
  ) {
    const options = {};
    for (const p of args[1].properties) {
      if (p.type !== "ObjectProperty" || p.computed) return;
      const key = p.key.name || p.key.value;
      if (
        !["x", "y", "count", "interval"].includes(key) ||
        Object.hasOwn(options, key)
      )
        return;
      if (key === "x" || key === "y")
        options[key] = newVarInputVal("var", text(p.value));
      else if (p.value.type === "NumericLiteral") options[key] = p.value.value;
      else return;
    }
    return { value: name, argvs: [args[0].value, options] };
  }
}
