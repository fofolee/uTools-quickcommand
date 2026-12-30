import { aiCode, parseAI } from "./askAI.js";
import { restoreOutputs } from "./restoreOutputs.js";
import { recorded, objectLoop, restorePositions } from "./recognize.js";
import * as t from "@babel/types";
import { program, print } from "./ast.js";
import {
  flow,
  node,
  section,
  control,
  port,
  expression,
  literal,
  reference,
  hostPorts,
} from "./document.js";
import { compile } from "./compile.js";

export function importScript(source, lookup = () => {}, previous = []) {
  if (!source.trim()) throw Error("请输入脚本");
  if (previous.length) {
    try {
      if (compile(previous) === source) return previous;
    } catch {
      /* Allow a script to repair an incomplete document. */
    }
  }
  const ast = program(source);
  const all = ast.body.filter((s) => !t.isEmptyStatement(s));
  const fns = all.slice(0, -1),
    last = all.at(-1)?.expression;
  const wrapped =
    !ast.directives.length &&
    t.isCallExpression(last) &&
    t.isIdentifier(last.callee, { name: "main" }) &&
    !last.arguments.length &&
    fns.some((f) => f.id?.name === "main") &&
    fns.every(
      (f) =>
        t.isFunctionDeclaration(f) &&
        !f.generator &&
        f.params.every((p) => t.isIdentifier(p))
    );
  const groups = wrapped
    ? fns
    : [{ id: { name: "main" }, body: ast, params: [] }];
  const flows = groups.map((f) => {
    const name = f.id.name;
    const doc = flow(
      name,
      previous.find((p) => p.name === name)?.label ||
        (name === "main" ? "主流程" : name)
    );
    doc.params = f.params.map((p) => port(p.name, p.name));
    doc.async = !!f.async;
    return doc;
  });
  function input(x, scope) {
    if (t.isStringLiteral(x) || t.isNumericLiteral(x) || t.isBooleanLiteral(x))
      return literal(x.value);
    if (t.isNullLiteral(x)) return literal(null);
    if (t.isIdentifier(x) && scope.has(x.name))
      return reference(scope.get(x.name));
    const src = print(x);
    if (scope.has(src)) return reference(scope.get(src));
    if (
      t.isArrayExpression(x) &&
      x.elements.every((e) => e && !t.isSpreadElement(e))
    )
      return { type: "array", value: x.elements.map((e) => input(e, scope)) };
    if (
      t.isObjectExpression(x) &&
      x.properties.every(
        (p) =>
          t.isObjectProperty(p) &&
          !p.computed &&
          (t.isIdentifier(p.key) || t.isStringLiteral(p.key))
      )
    )
      return {
        type: "object",
        value: Object.fromEntries(
          x.properties.map((p) => [
            p.key.name ?? p.key.value,
            input(p.value, scope),
          ])
        ),
      };
    return expression(src);
  }
  function sequence(statements, outer, root) {
    const scope = new Map(outer);
    const read = (x) => input(x, scope);
    const nested = (body, extra = []) =>
      sequence(
        t.isBlockStatement(body) ? body.body : [body],
        new Map([...scope, ...extra.map((p) => [p.symbol, p.id])])
      );
    function predicate(x) {
      if (
        t.isBinaryExpression(x) &&
        ["===", "!==", "<", ">", "<=", ">="].includes(x.operator)
      )
        return {
          operator: x.operator,
          left: read(x.left),
          right: read(x.right),
        };
      return { operator: "truthy", left: read(x), right: literal("") };
    }
    function action(x) {
      const wait = t.isAwaitExpression(x) ? "await" : undefined;
      const call = wait ? x.argument : x;
      if (
        !t.isCallExpression(call) ||
        call.arguments.some((a) => t.isSpreadElement(a))
      )
        return;
      const fn = call.callee;
      if (
        wait &&
        t.isArrowFunctionExpression(fn) &&
        fn.async &&
        fn.params.length === 1 &&
        t.isIdentifier(fn.params[0], { name: "input" }) &&
        t.isBlockStatement(fn.body) &&
        call.arguments.length === 1
      )
        return node("code", "JavaScript", {
          input: read(call.arguments[0]),
          script: print(t.program(fn.body.body, fn.body.directives)),
        });
      const op = print(call.callee),
        args = call.arguments.map(read);
      if (op === "console.log" && args.length === 1 && !wait)
        return node("log", "显示消息", { input: args[0] });
      const target = flows.find((f) => f.name === op && f.id !== "main");
      if (target && wait && args.length === target.params.length)
        return node("call", target.label, {
          target: target.id,
          bindings: Object.fromEntries(
            target.params.map((p, i) => [p.id, args[i]])
          ),
        });
      const capture = recorded(call, wait, args);
      if (capture) return capture;
      const def = lookup(op);
      if (op === "quickcommand.askAI") {
        const argvs = parseAI(call.arguments, read);
        if (argvs)
          return node("extension", def?.label || "AI问答", {
            op,
            wait,
            settings: { argvs },
            expression: aiCode(argvs),
          });
      }
      if (def && !def.component && !def.isControlFlow)
        return node("task", def.label, {
          definition: def.value,
          op,
          inputs: args,
          wait,
        });
    }
    function convert(s) {
      if (t.isForInStatement(s) || t.isBlockStatement(s))
        return objectLoop(s, read, sequence, scope);
      if (t.isIfStatement(s)) {
        const n = control("branch");
        n.sections = [];
        let cursor = s;
        while (t.isIfStatement(cursor)) {
          n.sections.push({
            ...section(
              n.sections.length ? "其他条件" : "满足",
              nested(cursor.consequent)
            ),
            test: predicate(cursor.test),
          });
          cursor = cursor.alternate;
        }
        if (cursor) n.sections.push(section("否则", nested(cursor)));
        return n;
      }
      if (t.isWhileStatement(s)) {
        const n = control("repeat");
        n.mode = "while";
        n.unbounded = true;
        n.test = predicate(s.test);
        n.sections[0].nodes = nested(s.body);
        return n;
      }
      if (
        t.isForStatement(s) &&
        s.init?.kind === "let" &&
        s.test?.type === "BinaryExpression"
      ) {
        const [first, limit] = s.init.declarations,
          name = first.id.name;
        const step = s.update,
          delta =
            step?.operator === "++" && step.argument.name === name
              ? literal(1)
              : step?.operator === "+=" && step.left.name === name
              ? read(step.right)
              : null;
        if (
          !name ||
          !delta ||
          !first.init ||
          s.test.left.name !== name ||
          !["<", "<="].includes(s.test.operator)
        )
          return;
        const n = control("repeat");
        n.index.symbol = name;
        if (
          limit &&
          s.init.declarations.length === 2 &&
          limit.id.name?.startsWith("count_") &&
          limit.id.name === s.test.right.name &&
          first.init.value === 0 &&
          step.operator === "++" &&
          s.test.operator === "<"
        )
          n.count = read(limit.init);
        else if (!limit)
          Object.assign(n, {
            mode: "range",
            compare: s.test.operator,
            start: read(first.init),
            end: read(s.test.right),
            step: delta,
          });
        else return;
        n.sections[0].nodes = nested(s.body, [n.index]);
        return n;
      }
      if (
        t.isForOfStatement(s) &&
        !s.await &&
        s.left.kind === "let" &&
        s.right.callee?.property?.name === "entries" &&
        !s.right.arguments.length
      ) {
        const items = s.left.declarations[0].id.elements;
        if (items?.length !== 2 || items.some((p) => !t.isIdentifier(p)))
          return;
        const n = control("repeat");
        n.mode = "array";
        n.index.symbol = items[0].name;
        n.item.symbol = items[1].name;
        n.source = read(s.right.callee.object);
        n.sections[0].nodes = nested(s.body, [n.index, n.item]);
        return n;
      }
      if (
        t.isTryStatement(s) &&
        (!s.handler || t.isIdentifier(s.handler.param))
      ) {
        const n = control("guard");
        n.sections[0].nodes = nested(s.block);
        if (s.handler) {
          n.error.symbol = s.handler.param.name;
          n.sections[1].nodes = nested(s.handler.body, [n.error]);
        }
        if (s.finalizer) n.sections[2].nodes = nested(s.finalizer);
        n.sections = n.sections.filter(
          (a) =>
            a.role === "try" || (a.role === "catch" ? s.handler : s.finalizer)
        );
        return n;
      }
      if (t.isSwitchStatement(s) && s.cases.length) {
        const n = control("switch");
        n.input = read(s.discriminant);
        n.sections = s.cases.map((c, i) => ({
          ...section(
            c.test ? "选项 " + (i + 1) : "其他",
            sequence(c.consequent, scope)
          ),
          match: c.test ? read(c.test) : undefined,
          fallthrough: true,
        }));
        return n;
      }
      if (t.isBreakStatement(s) && !s.label) return control("break");
      if (t.isContinueStatement(s) && !s.label) return control("continue");
      if (t.isReturnStatement(s))
        return node("return", "返回结果", {
          input: s.argument ? read(s.argument) : null,
        });
      if (t.isExpressionStatement(s)) return action(s.expression);
    }
    const list = [];
    for (const s of statements) {
      if (t.isEmptyStatement(s)) continue;
      if (
        root &&
        t.isExpressionStatement(s) &&
        t.isAssignmentExpression(s.expression, { operator: "=" }) &&
        t.isIdentifier(s.expression.left)
      ) {
        const { left, right } = s.expression;
        const p = root.locals.find((v) => v.symbol === left.name && !v.initial);
        if (p) {
          const op =
            action(right) || node("set", "设置变量", { input: read(right) });
          op.output = p;
          root.locals.splice(root.locals.indexOf(p), 1);
          list.push(op);
          continue;
        }
      }
      if (
        root &&
        s.kind === "let" &&
        s.declarations?.length === 1 &&
        t.isIdentifier(s.declarations[0].id)
      ) {
        const { id, init } = s.declarations[0];
        if (
          t.isCallExpression(init) &&
          t.isIdentifier(init.callee, { name: "__qcPassword" }) &&
          init.arguments.length === 1 &&
          t.isStringLiteral(init.arguments[0], {
            value: root.name + "." + id.name,
          })
        ) {
          const p = port(id.name, id.name);
          p.password = true;
          root.locals.push(p);
          scope.set(id.name, p.id);
          continue;
        }
        // Keep initializers after executable steps in place and expose their outputs.
        const op =
          action(init) ||
          (list.length && init
            ? node("set", "设置变量", { input: read(init) })
            : null);
        if (op) {
          op.output = port(id.name, id.name);
          list.push(op);
          scope.set(id.name, op.output.id);
          continue;
        }
        if (!list.length) {
          const p = port(id.name, id.name);
          if (init) p.initial = read(init);
          root.locals.push(p);
          scope.set(id.name, p.id);
          continue;
        }
      }
      list.push(convert(s) || node("code", "JavaScript", { script: print(s) }));
    }
    return list;
  }
  groups.forEach((f, i) => {
    const doc = flows[i];
    doc.nodes = sequence(
      [...f.body.directives, ...f.body.body],
      new Map([...hostPorts, ...doc.params].map((p) => [p.symbol, p.id])),
      doc
    );
    restoreOutputs(doc, input, hostPorts);
    restorePositions(
      doc.nodes,
      previous.find((p) => p.name === doc.name)?.nodes || []
    );
  });
  flows.sort((a, b) => Number(b.id === "main") - Number(a.id === "main"));
  compile(flows);
  return flows;
}
