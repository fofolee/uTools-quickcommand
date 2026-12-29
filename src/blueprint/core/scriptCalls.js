import * as t from "@babel/types";
import { expr, program } from "./ast.js";

// Raw JavaScript uses names, not the stable target IDs of call nodes.
export function scriptCalls(node, names) {
  const ids = new Set();
  function inspect(source, parse = expr) {
    if (!source || typeof source !== "string") return;
    try {
      t.traverseFast(parse(source), (part) => {
        if (
          (t.isCallExpression(part) || t.isOptionalCallExpression(part)) &&
          t.isIdentifier(part.callee) &&
          names.has(part.callee.name)
        ) {
          ids.add(names.get(part.callee.name));
        }
      });
    } catch {
      // The manager must still open while the user is editing an expression.
    }
  }
  function inputs(v) {
    if (!v || typeof v !== "object" || v.type === "literal") return;
    if (v.type === "expression") return inspect(v.value);
    for (const child of Object.values(v)) inputs(child);
  }
  if (node.kind === "code") inspect(node.script, program);
  if (node.kind === "extension") inspect(node.expression);
  if (node.kind === "task") inspect(node.original);
  for (const key of [
    "initial",
    "input",
    "inputs",
    "bindings",
    "test",
    "source",
    "count",
    "start",
    "end",
    "step",
  ])
    inputs(node[key]);
  for (const s of node.sections || []) inputs([s.test, s.match, s.yield]);
  return ids;
}
