import * as t from "@babel/types";
import { program } from "./ast.js";
import { results } from "./document.js";

// Recover structured results only for the initializer + terminal writes emitted by blocks.js.
export function restoreOutputs(flow, input, globals) {
  const ports = new Map(
    [...globals, ...flow.params, ...flow.locals].map((p) => [p.symbol, p])
  );
  function expressionOf(n) {
    if (n?.kind !== "code" || n.input) return;
    const body = program(n.script).body;
    return body.length === 1 ? body[0].expression : null;
  }
  function visit(nodes, outer) {
    const scope = new Map(outer);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!n.sections) {
        for (const p of results(n)) scope.set(p.symbol, p);
        continue;
      }
      const repeat = n.kind === "repeat";
      const before = nodes[i - 1],
        init = expressionOf(before);
      const p =
        before?.kind === "set"
          ? before.output
          : t.isAssignmentExpression(init, { operator: "=" })
          ? scope.get(init.left.name)
          : null;
      const reset =
        before?.kind === "set"
          ? before.input
          : init?.right
          ? input(init.right, new Map())
          : null;
      const candidate =
        p &&
        /^(?:v_n[a-z0-9]+|result[0-9]+)$/.test(p.symbol) &&
        (repeat
          ? reset?.type === "array" && !reset.value.length
          : reset?.type === "expression" && reset.value === "undefined");
      const writes = [];
      for (const s of n.sections) {
        const inner = new Map(scope);
        for (const local of [n.item, n.index, n.error])
          if (local) inner.set(local.symbol, local);
        const end = visit(s.nodes, inner);
        if (!candidate) continue;
        const x = expressionOf(s.nodes.at(-1));
        const match = repeat
          ? t.isCallExpression(x) &&
            t.isMemberExpression(x.callee) &&
            !x.callee.computed &&
            t.isIdentifier(x.callee.object, { name: p.symbol }) &&
            t.isIdentifier(x.callee.property, { name: "push" }) &&
            x.arguments.length === 1 &&
            !t.isSpreadElement(x.arguments[0])
          : t.isAssignmentExpression(x, { operator: "=" }) &&
            t.isIdentifier(x.left, { name: p.symbol });
        if (match)
          writes.push([
            s,
            input(
              repeat ? x.arguments[0] : x.right,
              new Map([...end].map(([k, v]) => [k, v.id]))
            ),
          ]);
      }
      if (writes.length) {
        for (const [s, v] of writes) {
          s.nodes.pop();
          s.yield = v;
        }
        n.output = p;
        flow.locals = flow.locals.filter((local) => local !== p);
        scope.set(p.symbol, p);
        nodes.splice(--i, 1);
      }
    }
    return scope;
  }
  visit(flow.nodes, ports);
}
