import * as t from "@babel/types";
import { print } from "./ast.js";
import { control, node } from "./document.js";
import { parseAction } from "../../js/composer/recording/parseActions.js";
import { newVarInputVal } from "../../js/composer/varInputValManager.js";

export function recorded(call, wait, inputs) {
  const adapter = parseAction(
    call,
    (x) =>
      t.isStringLiteral(x)
        ? newVarInputVal("str", x.value)
        : newVarInputVal("var", print(x)),
    print
  );
  if (!adapter) return;
  const { value: op, argvs } = adapter;
  if (Array.isArray(argvs))
    return node("task", "鼠标点击", { op, inputs, wait });
  return node("extension", op === "ubrowser" ? "网页自动化" : "模拟按键", {
    op,
    settings: { argvs },
    expression: print(call),
    wait,
  });
}

export function objectLoop(statement, read, sequence, scope) {
  const wrapped = t.isBlockStatement(statement) && statement.body.length === 2;
  const [init, s] = wrapped ? statement.body : [null, statement];
  if (
    !t.isForInStatement(s) ||
    s.left.kind !== "const" ||
    !t.isBlockStatement(s.body)
  )
    return;
  const key = s.left.declarations[0].id;
  const [decl, ...body] = s.body.body;
  const item = decl?.declarations?.[0];
  if (
    !t.isIdentifier(key) ||
    decl?.kind !== "const" ||
    decl.declarations.length !== 1 ||
    !t.isIdentifier(item.id) ||
    !t.isMemberExpression(item.init) ||
    !item.init.computed ||
    !t.isIdentifier(item.init.property, { name: key.name }) ||
    print(item.init.object) !== print(s.right)
  )
    return;
  const source = init?.declarations?.[0];
  if (
    wrapped &&
    (init.kind !== "const" ||
      init.declarations.length !== 1 ||
      !source.id.name?.startsWith("obj_") ||
      source.id.name !== s.right.name)
  )
    return;
  const n = control("repeat");
  n.mode = "object";
  n.source = read(wrapped ? source.init : s.right);
  n.index.symbol = key.name;
  n.item.symbol = item.id.name;
  n.sections[0].nodes = sequence(
    body,
    new Map([...scope, [key.name, n.index.id], [item.id.name, n.item.id]])
  );
  return n;
}

export function restorePositions(next, previous) {
  next.forEach((n, i) => {
    const old = previous[i];
    if (!old || old.kind !== n.kind || old.op !== n.op) return;
    // A clipboard import can replace a document with an unrelated sequence.
    // Only use a matching output symbol as an anchor for display metadata.
    if (old.output?.symbol !== n.output?.symbol) return;
    for (const key of ["position", "offset", "verticalOffset"])
      if (old[key]) n[key] = { ...old[key] };
    if (n.output) {
      if (old.note) n.note = old.note;
      n.label = old.label;
      n.output.label = old.output.label;
    }
    n.sections?.forEach((s, j) =>
      restorePositions(s.nodes, old.sections[j]?.nodes || [])
    );
  });
}
