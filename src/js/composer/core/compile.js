import * as t from "@babel/types";
import {
  identifier,
  expr,
  program,
  print,
  declare,
  assign,
  value,
  member,
  omitted,
} from "./ast.js";
import { structure } from "./blocks.js";
import { hostPorts, walk, results } from "./document.js";

// Await inside a nested function must not change the outer return type.
function needsAsync(node) {
  if (!node || t.isFunction(node)) return false;
  if (t.isAwaitExpression(node) || (t.isForOfStatement(node) && node.await))
    return true;
  return t.VISITOR_KEYS[node.type].some((key) => {
    const child = node[key];
    return Array.isArray(child) ? child.some(needsAsync) : needsAsync(child);
  });
}

function validateBindings(data, read) {
  if (!data || typeof data !== "object") return;
  if (data.__varInputVal__) {
    if (["reference", "template"].includes(data.binding?.type))
      read(data.binding);
    return;
  }
  for (const child of Object.values(data)) validateBindings(child, read);
}

export function compile(flows, debug, cancellable = false) {
  // Debug probes return the original value, so expressions run exactly once.
  function probe(id, event, key = "", v) {
    const args = [id, event, key].map((x) => t.stringLiteral(x));
    if (v) args.push(v);
    return t.callExpression(identifier(debug.name), args);
  }
  function capture(id, event, key, v) {
    return debug ? probe(id, event, key, v) : v;
  }
  const byId = new Map(flows.map((f) => [f.id, f]));
  function build(flow) {
    let async = !!flow.async;
    const ports = new Map([...hostPorts, ...flow.params].map((p) => [p.id, p]));
    const symbols = new Set(flow.params.map((p) => p.symbol));
    const prologue = [];
    // Register protected values before sampling locals derived from them.
    const locals = [
      ...flow.locals.filter((p) => p.password),
      ...flow.locals.filter((p) => !p.password),
    ];
    for (const p of locals) {
      const initial = p.password
        ? t.callExpression(identifier("__qcPassword"), [
            t.stringLiteral(flow.name + "." + p.symbol),
          ])
        : p.initial
        ? value(p.initial, ports)
        : null;
      prologue.push(declare(p.symbol, initial));
      ports.set(p.id, p);
      symbols.add(p.symbol);
    }
    if (debug)
      for (const p of [...locals, ...flow.params])
        prologue.push(
          t.expressionStatement(
            probe(flow.id, "port", p.id, identifier(p.symbol))
          )
        );
    // Legacy names can be written in different arms. Give each a single declaration.
    for (const n of walk(flow.nodes)) {
      if (n.disabled || n.wait === "callback") continue;
      for (const p of results(n)) {
        if (!symbols.has(p.symbol)) {
          prologue.push(declare(p.symbol, null));
          symbols.add(p.symbol);
        }
      }
    }
    function sequence(list, scope) {
      const statements = [];
      for (const n of list) {
        if (n.disabled) continue;
        try {
          if (debug?.checkCancellation || cancellable) {
            const stopped = debug?.checkCancellation
              ? probe(n.id, "cancelled")
              : expr(
                  'typeof quickcommand !== "undefined" && quickcommand.signal?.aborted'
                );
            statements.push(t.ifStatement(stopped, t.returnStatement()));
          }
          if (debug)
            statements.push(t.expressionStatement(probe(n.id, "start")));
          const start = statements.length;
          let ordinal = 0;
          const read = (input) =>
            capture(n.id, "input", String(++ordinal), value(input, scope));
          const args = () => {
            const inputs = n.inputs.slice();
            while (inputs.length && omitted(inputs.at(-1))) inputs.pop();
            return Array.from(inputs, (x) =>
              omitted(x) ? identifier("undefined") : read(x)
            );
          };
          if (n.sections) {
            if (n.output)
              statements.push(
                assign(
                  n.output.symbol,
                  n.kind === "repeat"
                    ? t.arrayExpression([])
                    : identifier("undefined")
                )
              );
            const checkpoint =
              n.kind !== "repeat"
                ? null
                : debug?.checkCancellation
                ? t.logicalExpression(
                    "&&",
                    probe(n.id, "shouldYield"),
                    t.awaitExpression(probe(n.id, "checkpoint"))
                  )
                : cancellable
                ? expr(
                    'typeof quickcommand !== "undefined" && quickcommand.shouldYield?.() && await quickcommand.checkpoint()'
                  )
                : null;
            statements.push(
              ...structure(n, scope, sequence, debug && probe, checkpoint)
            );
          } else if (n.kind === "code" && !n.input) {
            const parsed = program(n.script);
            statements.push(
              ...parsed.directives.map((d) =>
                t.expressionStatement(t.stringLiteral(d.value.value))
              ),
              ...parsed.body
            );
          } else if (n.kind === "return")
            statements.push(
              t.returnStatement(
                omitted(n.input)
                  ? null
                  : capture(n.id, "result", "", read(n.input))
              )
            );
          else if (n.kind === "break") statements.push(t.breakStatement());
          else if (n.kind === "continue")
            statements.push(t.continueStatement());
          else {
            let call;
            switch (n.kind) {
              case "code": {
                // 新节点在独立函数中返回结果，历史内联脚本仍共享流程作用域。
                const body = program(n.script);
                const fn = t.arrowFunctionExpression(
                  [identifier("input")],
                  t.blockStatement(body.body, body.directives),
                  true
                );
                call = t.awaitExpression(t.callExpression(fn, [read(n.input)]));
                break;
              }
              case "log":
                call = t.callExpression(expr("console.log"), [read(n.input)]);
                break;
              case "set":
                call = read(n.input);
                break;
              case "call": {
                const target = byId.get(n.target);
                if (!target) throw Error("子流程不存在");
                call = t.callExpression(
                  identifier(target.name),
                  target.params.map((p, i) =>
                    read(
                      n.bindings?.[p.id] ??
                        n.legacyArgs?.[i] ?? { type: "literal", value: "" }
                    )
                  )
                );
                break;
              }
              case "task":
                if (n.op === "quickcomposer.invoke" && omitted(n.inputs[0]))
                  throw Error("请选择已有命令");
                call = n.original
                  ? expr(n.original)
                  : t.callExpression(expr(n.op), args());
                break;
              case "extension":
                validateBindings(n.settings?.argvs, read);
                if (!n.expression?.trim()) throw Error("请先配置此操作");
                call = expr(n.expression.trim().replace(/;$/, ""));
                break;
              default:
                throw Error("无法识别的操作 " + n.kind);
            }
            if (
              debug &&
              (n.kind === "extension" || n.original) &&
              t.isCallExpression(call)
            ) {
              call.arguments = call.arguments.map((arg, i) =>
                t.isExpression(arg)
                  ? probe(n.id, "input", String(i + 1), arg)
                  : arg
              );
            }
            if (n.wait === "await" || n.kind === "call") {
              async = true;
              call = t.awaitExpression(call);
            }
            if (n.wait === "callback" && n.callback) {
              const result = identifier("_value");
              const values = [
                ...(n.output || !n.fields?.length ? [result] : []),
                ...(n.fields || []).map((f) => member(result, f.path)),
              ];
              const callback = t.arrowFunctionExpression(
                [result],
                t.callExpression(identifier(n.callback), values)
              );
              call = t.callExpression(
                t.memberExpression(call, identifier("then")),
                [callback]
              );
            }
            if (n.wait === "callback" || !results(n).length)
              statements.push(
                t.expressionStatement(
                  n.wait === "callback"
                    ? call
                    : capture(n.id, "result", "", call)
                )
              );
            else {
              const base = n.output?.symbol || "tmp_" + n.id.replace(/-/g, "_");
              statements.push(
                n.output ? assign(base, call) : declare(base, call)
              );
              for (const f of n.fields || [])
                statements.push(
                  assign(f.symbol, member(identifier(base), f.path))
                );
            }
          }
          if (n.writeTo && n.wait !== "callback" && n.output) {
            const target = flow.locals.find((p) => p.id === n.writeTo);
            if (!target) throw Error("写入的流程变量已被移除");
            if (target.password) throw Error("密码变量仅可在流程管理中修改");
            statements.push(assign(target.symbol, identifier(n.output.symbol)));
          }
          if (debug) {
            if (n.wait !== "callback")
              for (const p of results(n))
                statements.push(
                  t.expressionStatement(
                    probe(n.id, "output", p.id, identifier(p.symbol))
                  )
                );
            if (n.writeTo && n.output && n.wait !== "callback")
              statements.push(
                t.expressionStatement(
                  probe(n.id, "port", n.writeTo, identifier(n.output.symbol))
                )
              );
            // 只在调试时捕获调用错误，保留原始异常给外层异常分支。
            if (["task", "extension", "call"].includes(n.kind)) {
              const error = identifier("_nodeError");
              statements.push(
                t.tryStatement(
                  t.blockStatement(statements.splice(start)),
                  t.catchClause(
                    error,
                    t.blockStatement([
                      t.expressionStatement(probe(n.id, "error", "", error)),
                      t.throwStatement(error),
                    ])
                  )
                )
              );
            }
            if (debug.until === n.id) statements.push(t.returnStatement());
          }
          if (n.wait !== "callback")
            results(n).forEach((p) => scope.set(p.id, p));
        } catch (e) {
          throw Error(n.label + " · " + e.message);
        }
      }
      return statements;
    }
    const statements = [...prologue, ...sequence(flow.nodes, ports)];
    const block = t.blockStatement(statements);
    async ||= needsAsync(block);
    return t.functionDeclaration(
      identifier(flow.name),
      flow.params.map((p) => identifier(p.symbol)),
      block,
      false,
      async
    );
  }
  const entry = flows.find((f) => f.id === "main");
  if (!entry) throw Error("缺少主流程");
  const script = print(
    t.program(
      [...flows.filter((f) => f !== entry), entry]
        .map(build)
        .concat(
          t.expressionStatement(t.callExpression(identifier(entry.name), []))
        )
    )
  );
  program(script);
  return script;
}
