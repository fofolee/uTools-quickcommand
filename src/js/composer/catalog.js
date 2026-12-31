import { commandCategories, menuCategories } from "./commands";
import { control, node, port, literal, copy, section } from "./core/document";
import { fromOption } from "./core/legacy";
const registry = new Map(),
  aliases = new Map();
for (const group of commandCategories) {
  for (const def of group.commands) {
    if (
      def.isControlFlow ||
      ["return", "injectJs", "console.log"].includes(def.value)
    )
      continue;
    registry.set(def.value, def);
    for (const option of def.subCommands || []) aliases.set(option.value, def);
  }
}
export const operations = menuCategories(window.processPlatform)
  .map((group) => ({
    ...group,
    commands: group.commands.filter((def) => registry.has(def.value)),
  }))
  .filter((group) => group.commands.length);
const menuById = new Map(
  operations.flatMap((group) =>
    group.commands.map((def) => [def.value, { group, def }])
  )
);
export const lookup = (value) => registry.get(value) || aliases.get(value);
// Older Mac flows can point to a parent that has since been split.
export function definitionFor(n) {
  const action = lookup(n.op);
  return action?.useParentDefinition ? action : lookup(n.definition) || action;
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
].map((kind) => ({
  label: control(kind).label,
  value: "@" + kind,
  ...(kind === "log" && { keywords: "显示消息 日志 输出消息 console.log" }),
}));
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
  if (value === "quickcommand.classifyAI") {
    const n = control("switch");
    n.op = value;
    n.label = lookup(value).label;
    n.sections = [
      { ...section("问题反馈"), match: literal("描述故障、报错或异常行为") },
      { ...section("功能建议"), match: literal("请求新功能或改进现有体验") },
      section("其他"),
    ];
    return n;
  }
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
    definition: d.useParentDefinition ? d.value : value,
  };
  if (!d.neverHasOutput)
    common.output = port(
      d.subCommands?.find((s) => s.value === op)?.outputs?.label ||
        d.outputs?.label
    );
  const label = menuById.get(d.value)?.def.label || d.label;
  if (value === "quickcommand.locateAI") {
    common.fields = Object.entries(d.outputs.structure).map(
      ([path, field]) => ({
        ...port(field.label),
        path,
      })
    );
  }
  if (d.component)
    return node("extension", label, {
      ...common,
      op: value,
      settings: preset ? { preset } : {},
    });
  return node("task", label, { ...common, op, inputs: defaults(d, op) });
}

export const basicKinds = ["@set", "@log", "@return", "@code"];
export function categoryPath(n) {
  if (n.kind === "call") return "调用子流程";
  const builtin = primitives.find((p) => p.value === "@" + n.kind);
  if (builtin && !n.op)
    return (
      (basicKinds.includes(builtin.value) ? "基础" : "逻辑控制") +
      " › " +
      builtin.label
    );
  const source = definitionFor(n);
  if (!source) return n.op || "";
  const { group: category, def } = menuById.get(source.value) || {
    def: source,
  };
  const sub = def.subCommands?.find((d) => d.value === n.op);
  return [
    ...new Set(
      [category?.label, def.section, def.label, sub?.label].filter(Boolean)
    ),
  ].join(" › ");
}

export function unavailable(value = "") {
  if (
    value === "Linux 自动化" ||
    value === "quickcomposer.system.os.focusX11Window"
  )
    return window.processPlatform !== "linux";
  if (value === "Win自动化" || value.startsWith("quickcomposer.windows."))
    return window.processPlatform !== "win32";
  if (value === "Mac自动化" || value.startsWith("quickcomposer.macos."))
    return window.processPlatform !== "darwin";
  return false;
}
