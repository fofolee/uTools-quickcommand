import * as t from "@babel/types";
import { value, test, identifier as ident, declare, assign } from "./ast.js";

export function structure(n, ports, sequence, probe, checkpoint) {
  const input = (v, label) => (probe ? probe(n.id, "input", label, v) : v);
  const read = (x, label = "值") => input(value(x, ports), label);
  const body = (s, bindings = []) => {
    const inner = new Map(ports);
    bindings.forEach((p) => inner.set(p.id, p));
    const statements = sequence(s.nodes, inner);
    if (probe)
      statements.unshift(
        t.expressionStatement(probe(n.id, "section", s.id)),
        ...bindings.map((p) =>
          t.expressionStatement(probe(n.id, "port", p.id, ident(p.symbol)))
        )
      );
    if (n.output && s.yield) {
      const v = probe
        ? probe(n.id, "yield", s.id, value(s.yield, inner))
        : value(s.yield, inner);
      if (n.kind === "repeat")
        statements.push(
          t.expressionStatement(
            t.callExpression(
              t.memberExpression(ident(n.output.symbol), ident("push")),
              [v]
            )
          )
        );
      else statements.push(assign(n.output.symbol, v));
    }
    return t.blockStatement(statements);
  };
  const sections = n.sections;
  switch (n.kind) {
    case "branch": {
      let other = null;
      for (const s of sections.slice().reverse()) {
        if (!s.test) {
          other = body(s);
          continue;
        }
        const condition = test(s.test, ports);
        other = t.ifStatement(input(condition, s.label), body(s), other);
      }
      return [other];
    }
    case "switch":
      return [
        t.switchStatement(
          read(n.input),
          sections.map((s) => {
            const lines = body(s).body;
            if (!s.fallthrough && !t.isBreakStatement(lines.at(-1)))
              lines.push(t.breakStatement());
            return t.switchCase(s.match ? read(s.match) : null, lines);
          })
        ),
      ];
    case "guard": {
      const find = (role) => sections.find((s) => s.role === role);
      const handler = find("catch"),
        final = find("finally");
      return [
        t.tryStatement(
          body(find("try")),
          handler
            ? t.catchClause(ident(n.error.symbol), body(handler, [n.error]))
            : null,
          final ? body(final) : null
        ),
      ];
    }
    case "repeat": {
      const index = n.index.symbol,
        item = n.item.symbol;
      const i = ident(index);
      const block = body(
        sections[0],
        ["object", "array"].includes(n.mode)
          ? [n.index, n.item]
          : n.mode === "while" && n.unbounded
          ? []
          : [n.index]
      );
      // 空循环也必须让出事件循环，才能接收停止按钮的点击。
      if (checkpoint)
        block.body.unshift(t.ifStatement(checkpoint, t.returnStatement()));
      const zero = t.numericLiteral(0);
      const inc = t.updateExpression("++", i);
      if (n.mode === "array")
        return [
          t.forOfStatement(
            t.variableDeclaration("let", [
              t.variableDeclarator(t.arrayPattern([i, ident(item)])),
            ]),
            t.callExpression(
              t.memberExpression(read(n.source, "数据列表"), ident("entries")),
              []
            ),
            block
          ),
        ];
      if (n.mode === "object") {
        const object = ident("obj_" + index);
        block.body.unshift(
          declare(item, t.memberExpression(object, i, true), "const")
        );
        return [
          t.blockStatement([
            declare(object.name, read(n.source), "const"),
            t.forInStatement(declare(index, null, "const"), object, block),
          ]),
        ];
      }
      if (n.mode === "range")
        return [
          t.forStatement(
            declare(index, read(n.start, "起点")),
            t.binaryExpression(n.compare || "<=", i, read(n.end, "终点")),
            t.assignmentExpression("+=", i, read(n.step, "步长")),
            block
          ),
        ];
      if (n.mode === "while") {
        const check = input(test(n.test, ports), "条件");
        if (n.unbounded) return [t.whileStatement(check, block)];
        if (!Number.isSafeInteger(n.limit) || n.limit < 1)
          throw Error("请设置有效的最大循环次数");
        return [
          t.forStatement(
            declare(index, zero),
            t.logicalExpression(
              "&&",
              t.binaryExpression("<", i, t.numericLiteral(n.limit)),
              check
            ),
            inc,
            block
          ),
        ];
      }
      const count = ident("count_" + index);
      const init = declare(index, zero);
      init.declarations.push(
        t.variableDeclarator(count, read(n.count, "次数"))
      );
      return [
        t.forStatement(init, t.binaryExpression("<", i, count), inc, block),
      ];
    }
    default:
      throw Error("无法识别的控制结构 " + n.kind);
  }
}
