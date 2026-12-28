import { readSequence, flatten } from "./workflow/model.js";
import { names } from "./workflow/variables.js";

function field(root, path) {
  return root + (path.startsWith("[") ? "" : ".") + path;
}
export function generateCode(flow, trace) {
  const { name = "main", customVariables: vars = [] } = flow;
  const tree = flow.steps || readSequence(flow.commands);
  const commands = flatten(tree);
  const params = vars.filter((v) => v.type === "param").map((v) => v.name);
  const async =
    flow.async ||
    commands.some(
      (c) => !c.disabled && (c.asyncMode || /\bawait\b/.test(c.code || ""))
    );
  const lines = [
    "// " + String(flow.label || name).replace(/[\r\n\u2028\u2029]/g, " "),
    (async ? "async " : "") +
      "function " +
      name +
      "(" +
      params.join(", ") +
      ") {",
  ];
  const declared = new Set(params);
  const taken = new Set([
    ...vars.map((v) => v.name),
    ...commands.flatMap((c) => names(c.outputVariable)),
  ]);
  let temp = "__result";
  while (taken.has(temp)) temp += "_";
  function assign(key, value, depth) {
    // Outputs produced inside a branch are visible after its join, including skipped arms.
    const prefix = declared.has(key) ? "" : depth > 1 ? "var " : "let ";
    declared.add(key);
    return (
      prefix + key + (value == null || value === "" ? "" : " = " + value) + ";"
    );
  }
  for (const v of vars)
    if (v.type === "var") lines.push("  " + assign(v.name, v.value, 1));
  function statement(c, depth) {
    const { code, asyncMode, callbackFunc, outputVariable: out } = c;
    if (!code) return [];
    if (c.isControlFlow || c.commandType) return [code];
    if (c.value === "injectJs" && !out?.name && !asyncMode)
      return [code + "\n;"];
    const results = names(out);
    const details = Object.entries(out?.details || {}).filter(([, v]) => v);
    const expr = (asyncMode === "await" ? "await " : "") + code;
    if (asyncMode === "then" && callbackFunc) {
      if (!details.length) return [code + ".then(" + callbackFunc + ");"];
      return [
        code +
          ".then(" +
          temp +
          " => " +
          callbackFunc +
          "(" +
          [
            ...(out.name ? [temp] : []),
            ...details.map(([path]) => field(temp, path)),
          ].join(", ") +
          "));",
      ];
    }
    if (!results.length || asyncMode === "then") return [expr + ";"];
    const base = out.name || temp;
    return [
      assign(base, expr, depth),
      ...details.map(([p, key]) => assign(key, field(base, p), depth)),
    ];
  }
  function emit(c, depth) {
    if (!c || c.disabled) return;
    const fragment = statement(c, depth).map((s) => "  ".repeat(depth) + s);
    lines.push(...fragment);
    trace?.(c, fragment.join("\n"));
  }
  function compile(steps, depth) {
    for (const { action, arms, join } of steps) {
      if (action.disabled) continue;
      emit(action, depth);
      for (const arm of arms || []) {
        emit(arm.marker, depth);
        compile(arm.steps, depth + 1);
      }
      emit(join, depth);
    }
  }
  compile(tree, 1);
  lines.push("};");
  if (name === "main") lines.push("\nmain();");
  return lines.join("\n");
}
export function generateFlowsCode(flows) {
  const [entry, ...others] = flows;
  return entry
    ? [...others, entry].map((f) => generateCode(f)).join("\n\n")
    : "";
}
