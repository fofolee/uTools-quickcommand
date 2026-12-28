import { getUniqueId as uid } from "../../common/uuid.js";
import { controlCode } from "../controlSyntax.js";
import { controlCommands } from "../commands/controlCommands.js";

// A sequence owns its steps. A control owns its arms and a single join.
export function readSequence(commands = []) {
  const root = [],
    stack = [];
  let list = root;
  for (const action of commands) {
    const { chainId, commandType } = action;
    const frame = stack.at(-1);
    if (!chainId || ["break", "continue"].includes(commandType)) {
      list.push({ action });
    } else if (frame?.id === chainId) {
      if (commandType === "end") {
        frame.block.join = action;
        list = stack.pop().parent;
      } else {
        list = [];
        frame.block.arms.push({ marker: action, steps: list });
      }
    } else {
      const block = { action, arms: [{ steps: [] }] };
      list.push(block);
      stack.push({ id: chainId, parent: list, block });
      list = block.arms[0].steps;
    }
  }
  return root;
}
export function flatten(steps, result = []) {
  for (const { action, arms, join } of steps) {
    result.push(action);
    for (const arm of arms || []) {
      if (arm.marker) result.push(arm.marker);
      flatten(arm.steps, result);
    }
    if (join) result.push(join);
  }
  return result;
}
export function readFlows(flows) {
  if (!flows?.length) return [newFlow()];
  return flows.map(({ commands, ...meta }, i) => ({
    customVariables: [],
    ...meta,
    id: i === 0 ? "main" : meta.id || uid(),
    name: i === 0 ? "main" : meta.name,
    label: meta.label || meta.name || "主流程",
    steps: readSequence(
      (commands || []).map((c) => (c.id ? c : { ...c, id: uid() }))
    ),
  }));
}
export function writeFlow({ steps, ...meta }) {
  return { ...meta, commands: flatten(steps) };
}
export function newFlow(name = "main", params = []) {
  return {
    name,
    id: name === "main" ? "main" : uid(),
    label: name === "main" ? "主流程" : name,
    steps: [],
    customVariables: params.map((name) => ({ type: "param", name })),
  };
}
export function controlAction(def, type, chainId = uid()) {
  const sub = def.subCommands.find((s) => s.value === type);
  const argvs = Object.fromEntries(
    (sub.config || []).map((c) => [c.name, c.defaultValue ?? ""])
  );
  if (type === "while" || type === "else if") argvs.condition = "false";
  if (type === "switch") argvs.expression = "0";
  if (type === "case") argvs.value = "0";
  return {
    ...def,
    id: uid(),
    commandType: type,
    chainId,
    argvs,
    code: controlCode(sub.codeTemplate, argvs),
  };
}
export function createStep(def) {
  if (!def.commandChain) return { action: { ...def, id: uid() } };
  const chain = uid();
  return readSequence(
    def.commandChain.map((t) => controlAction(def, t, chain))
  )[0];
}
export function addArm(block, type) {
  const { action, arms } = block;
  const def = controlCommands.commands.find((d) => d.value === action.value);
  const marker = controlAction(def, type, action.chainId);
  if (type === "case") {
    const values = new Set(arms.map((a) => a.marker?.argvs?.value));
    let n = 0;
    while (values.has(String(n))) n++;
    marker.argvs.value = String(n);
    marker.code = "case " + n + ":";
  }
  const before = arms.findIndex((a) =>
    ["else", "finally", "default"].includes(a.marker?.commandType)
  );
  arms.splice(before < 0 ? arms.length : before, 0, { marker, steps: [] });
  return marker;
}
export function locate(steps, id) {
  for (const [index, block] of steps.entries()) {
    const base = { block, list: steps, index };
    if (block.action.id === id) return { ...base, action: block.action };
    if (block.join?.id === id)
      return { ...base, action: block.join, join: true };
    for (const arm of block.arms || []) {
      if (arm.marker?.id === id) return { ...base, action: arm.marker, arm };
      const found = locate(arm.steps, id);
      if (found) return found;
    }
  }
}
export function after(steps, selection) {
  if (!selection) return { list: steps, index: steps.length };
  const { block, list, index, arm, join } = selection;
  if (!block.arms || join || block.action.isCollapsed)
    return { list, index: index + 1 };
  const body = arm || block.arms[block.action.value === "switch" ? 1 : 0];
  return body ? { list: body.steps, index: 0 } : { list, index: index + 1 };
}
export function move(steps, from, to) {
  const target = locate(steps, to);
  if (
    !target ||
    target.arm ||
    target.join ||
    ["break", "continue"].includes(target.action.commandType)
  )
    return false;
  if (locate([target.block], from)) return false;
  const dest =
    from === "entry"
      ? { list: steps, index: 0 }
      : after(steps, locate(steps, from));
  target.list.splice(target.index, 1);
  if (dest.list === target.list && dest.index > target.index) dest.index--;
  dest.list.splice(dest.index, 0, target.block);
  return true;
}
export function remove(selection, keep = false) {
  const { arm, block, list, index, join } = selection;
  if (arm) {
    const i = block.arms.indexOf(arm);
    if (keep) block.arms[i - 1].steps.push(...arm.steps);
    block.arms.splice(i, 1);
  } else if (!join) {
    const children = keep
      ? block.arms.flatMap((a) =>
          a.steps.filter((s) => s.action.chainId !== block.action.chainId)
        )
      : [];
    list.splice(index, 1, ...children);
  }
}
export function duplicate(block, clone) {
  const copy = clone(block),
    chains = new Map();
  for (const c of flatten([copy])) {
    c.id = uid();
    delete c.position;
    if (c.chainId) {
      if (!chains.has(c.chainId)) chains.set(c.chainId, uid());
      c.chainId = chains.get(c.chainId);
    }
  }
  return copy;
}
