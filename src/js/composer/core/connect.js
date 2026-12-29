import { reference, results } from "./document.js";
export function connectInput(n, previous, schema = []) {
  if (!previous || previous.disabled || previous.wait === "callback") return;
  const [p] = results(previous);
  if (!p) return;
  const ref = reference(p.id);
  const clipboard = previous.op === "quickcommand.readClipboardContent";
  const detected =
    previous.op === "quickcomposer.file.operation" &&
    previous.settings?.argvs?.operation === "detect";
  switch (n.kind) {
    case "set":
    case "return":
    case "log":
      n.input = ref;
      break;
    case "switch":
      n.input = clipboard || detected ? reference(p.id, "kind") : ref;
      break;
    case "branch":
      n.sections[0].test.left = detected ? reference(p.id, "isText") : ref;
      break;
    case "repeat":
      if (
        previous.input?.type === "literal" &&
        previous.kind === "set" &&
        typeof previous.input.value === "number"
      ) {
        n.count = ref;
        break;
      }
      n.mode = "array";
      n.source = ref;
      break;
    case "call": {
      const key = Object.keys(n.bindings)[0];
      if (key) n.bindings[key] = ref;
      break;
    }
    case "task": {
      const index = schema.findIndex((f) =>
        [
          "VariableInput",
          "NumberInput",
          "QInput",
          "ArrayEditor",
          "DictEditor",
        ].includes(f.component)
      );
      if (index >= 0) n.inputs[index] = ref;
      break;
    }
    case "extension": {
      const v = {
        __varInputVal__: true,
        isString: false,
        value: p.symbol,
        binding: ref,
      };
      if (clipboard && n.op === "quickcomposer.file.operation") {
        if (n.settings.preset === "write:image") {
          n.settings.initialContent = {
            ...v,
            binding: reference(p.id, "image"),
            value: p.symbol + ".image",
          };
          return;
        }
        v.binding = reference(p.id, "path");
        v.value = p.symbol + ".path";
      }
      if (n.op === "ubrowser")
        n.settings.argvs = { goto: { url: v }, operations: [], run: {} };
      if (n.op === "quickcomposer.file.operation" || n.op === "axios")
        n.settings.initialInput = v;
    }
  }
}
