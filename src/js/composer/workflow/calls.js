import { newVarInputVal, stringifyVarInputVal } from "../varInputValManager.js";

// Store executable code with the link so older runtimes can still call the function.
export function bindCall(action, flow, inputs = action.call?.inputs || []) {
  const params = flow.customVariables
    .filter((v) => v.type === "param")
    .map((v) => v.name);
  const previous = action.call?.params || [];
  const values = params.map((name, i) => {
    const same = previous.indexOf(name);
    if (same >= 0) return inputs[same];
    if (previous[i] && params.includes(previous[i])) return newVarInputVal();
    return inputs[i] || newVarInputVal();
  });
  const code =
    flow.name +
    "(" +
    values.map((v) => stringifyVarInputVal(v) || "undefined").join(", ") +
    ")";
  Object.assign(action, {
    value: "injectJs",
    label: "调用 · " + flow.label,
    neverHasOutput: false,
    description: "",
    asyncMode: "await",
    code,
    argvs: [code],
    call: { id: flow.id, params, inputs: values },
  });
}
export function refreshCalls(flows) {
  const targets = new Map(flows.map((f) => [f.id, f]));
  for (const f of flows)
    for (const a of f.commands) {
      if (a.call && targets.has(a.call.id)) bindCall(a, targets.get(a.call.id));
    }
}
export function callable(flows, current) {
  const blocked = new Set([current]);
  // A newly created call must not introduce a direct or indirect cycle.
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of flows)
      if (
        !blocked.has(f.id) &&
        f.commands.some((c) => blocked.has(c.call?.id))
      ) {
        blocked.add(f.id);
        changed = true;
      }
  }
  return flows.filter((f) => f.id !== "main" && !blocked.has(f.id));
}
