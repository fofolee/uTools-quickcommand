import { create, lookup, fields } from "./catalog";

const supported = [
  "type.get",
  "type.check",
  "string.reverse",
  "string.replace",
  "string.substring",
  "string.trim",
  "string.changeCase",
  "string.split",
  "array.at",
  "array.length",
  "array.join",
  "array.slice",
  "array.unique",
].map((key) => "quickcomposer.data." + key);
supported.push("utools.copyText", "utools.showNotification");

export const aiCatalog = new Map(
  supported.map((op) => {
    const def = lookup(op);
    const sub = def.subCommands?.find((s) => s.value === op);
    return [
      op,
      {
        label: sub?.label || def.label,
        inputs: fields(def, op),
        output: !def.neverHasOutput,
        create: () => create(op, []),
      },
    ];
  })
);
