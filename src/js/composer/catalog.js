import { commandCategories } from "./commands";
import { control, node, port, literal, reference, copy } from "./core/document";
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
    definition: value,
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
export function sample() {
  const source = control("set"),
    repeat = control("repeat"),
    branch = control("branch"),
    yes = control("log"),
    no = control("log"),
    end = control("log");
  source.label = "练习分数";
  source.input = literal([85, 48, 98]);
  repeat.mode = "array";
  repeat.source = reference(source.output.id);
  branch.sections[0].test = {
    operator: ">=",
    left: reference(repeat.item.id),
    right: literal(60),
  };
  yes.input = literal("通过");
  no.input = literal("继续练习");
  branch.sections[0].nodes.push(yes);
  branch.sections[1].nodes.push(no);
  repeat.sections[0].nodes.push(branch);
  repeat.sections[0].yield = reference(repeat.item.id);
  repeat.output = port("汇总分数");
  end.input = reference(repeat.output.id);
  return [source, repeat, end];
}
