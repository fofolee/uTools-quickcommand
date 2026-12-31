import { commandCategories } from "./commands";
import { control, node, port, literal, copy } from "./core/document";
import { fromOption } from "./core/legacy";
const registry = new Map(),
  aliases = new Map();
export const operations = commandCategories
  .map((group) => ({
    ...group,
    commands: group.commands.filter((def) => {
      if (
        def.isControlFlow ||
        ["return", "injectJs", "console.log"].includes(def.value)
      )
        return false;
      registry.set(def.value, def);
      for (const option of def.subCommands || [])
        aliases.set(option.value, def);
      return true;
    }),
  }))
  .filter((g) => g.commands.length);
export const lookup = (value) => registry.get(value) || aliases.get(value);
// Older Mac flows can point to a parent that has since been split.
export function definitionFor(n) {
  const action = lookup(n.op);
  return action?.section ? action : lookup(n.definition) || action;
}
export const primitives = [
  "log",
  "set",
  "branch",
  "repeat",
  "switch",
  "guard",
  "break",
  "continue",
  "return",
  "code",
].map((kind) => ({ label: control(kind).label, value: "@" + kind }));
export function fields(def, op) {
  return [
    ...(def?.config || []),
    ...(def?.subCommands?.find((d) => d.value === op)?.config || []),
  ];
}
export function defaults(def, op) {
  return fields(def, op).map((f) =>
    f.defaultValue == null && f.component !== "VariableInput"
      ? { type: "omit" }
      : fromOption(
          copy(
            f.defaultValue ??
              (f.component === "VariableInput"
                ? {
                    __varInputVal__: true,
                    isString: !f.disableToggleType,
                    value: "",
                  }
                : null)
          )
        )
  );
}
export function create(value, flows) {
  if (value === "@code")
    return node("code", "JavaScript", {
      input: literal("  你好，世界  "),
      script:
        "// input 是上方的输入值，return 的结果可供下游引用。\nreturn String(input).trim();",
      output: port("执行结果"),
    });
  if (value.startsWith("@")) return control(value.slice(1));
  if (value.startsWith("#")) {
    const f = flows.find((f) => f.id === value.slice(1));
    return node("call", f.label, {
      target: f.id,
      bindings: Object.fromEntries(f.params.map((p) => [p.id, literal("")])),
      output: port(),
    });
  }
  const [base, preset] = value.split("::");
  value = base;
  const d = lookup(value);
  const op =
    d.subCommands?.find((s) => s.value === value)?.value ||
    d.subCommands?.[0]?.value ||
    value;
  const common = {
    wait: d.subCommands?.find((s) => s.value === op)?.asyncMode || d.asyncMode,
    definition: d.section ? d.value : value,
  };
  if (!d.neverHasOutput)
    common.output = port(
      d.subCommands?.find((s) => s.value === op)?.outputs?.label ||
        d.outputs?.label
    );
  if (d.component)
    return node("extension", d.label, {
      ...common,
      op: value,
      settings: preset ? { preset } : {},
    });
  return node("task", d.label, { ...common, op, inputs: defaults(d, op) });
}

export const basicKinds = ["@set", "@log", "@return", "@code"];
export function categoryPath(n) {
  if (n.kind === "call") return "调用子流程";
  if (n.op === "quickcomposer.invoke") return "基础 › 调用已有命令";
  const builtin = primitives.find((p) => p.value === "@" + n.kind);
  if (builtin)
    return (
      (basicKinds.includes(builtin.value) ? "基础" : "逻辑") +
      " › " +
      builtin.label
    );
  const def = definitionFor(n);
  if (!def) return n.op || "";
  const category = operations.find((g) => g.commands.includes(def));
  const sub = def.subCommands?.find((d) => d.value === n.op);
  return [
    ...new Set(
      [category?.label, def.section, def.label, sub?.label].filter(Boolean)
    ),
  ].join(" › ");
}

export function unavailable(value = "") {
  if (value === "quickcomposer.system.os.focusX11Window")
    return window.processPlatform !== "linux";
  if (value === "Win自动化" || value.startsWith("quickcomposer.windows."))
    return !!window.utools?.isMacOS?.();
  if (value === "Mac自动化" || value.startsWith("quickcomposer.macos."))
    return !!window.utools?.isWindows?.();
  return false;
}
