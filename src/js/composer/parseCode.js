import { parseControl } from "./controlSyntax.js";
import { previousSteps, restoreLayout } from "./reconcile.js";
import { parseAction } from "./recording/parseActions.js";
import { parse } from "@babel/parser";
import { getUniqueId } from "../common/uuid.js";
import { newVarInputVal } from "./varInputValManager.js";
import { generateCode, generateFlowsCode } from "./generateCode.js";

// Parse only. Unrecognised syntax stays in the shared lexical scope of the flow.
export function parseCode(source, find, previous = []) {
  if (!source.trim()) throw Error("请输入 JavaScript");
  if (previous.length && source === generateFlowsCode(previous))
    return previous;
  const ast = parse(source, {
    allowAwaitOutsideFunction: true,
    allowReturnOutsideFunction: true,
  });
  const text = (n) => {
    const code = source.slice(n.start, n.end);
    return n.extra?.parenthesized ? "(" + code + ")" : code;
  };
  const node = (value, props) => ({
    ...find(value),
    value,
    id: getUniqueId(),
    ...props,
  });
  function callNode(statement) {
    let expression = statement.expression;
    const awaited = expression?.type === "AwaitExpression";
    if (awaited) expression = expression.argument;
    if (expression?.type !== "CallExpression") return;
    const name = text(expression.callee),
      def = find(name);

    const args = expression.arguments;
    const meta = {
      code: text(expression),
      asyncMode: awaited ? "await" : null,
    };
    const input = (a) =>
      a.type === "StringLiteral"
        ? newVarInputVal("str", a.value)
        : newVarInputVal(
            "var",
            a.type === "SequenceExpression" ? "(" + text(a) + ")" : text(a)
          );
    const action = parseAction(expression, input, text);
    if (action) return node(action.value, { ...meta, argvs: action.argvs });
    if (!def || def.isExpression || def.isControlFlow) return;
    if (
      name === "quickcomposer.invoke" &&
      args.length === 2 &&
      args[0].type === "StringLiteral"
    ) {
      return node(name, { ...meta, argvs: [args[0].value, input(args[1])] });
    }
    if (def.component) return;
    const config = [
      ...(def.config || []),
      ...(def.subCommands?.find((c) => c.value === name)?.config || []),
    ];
    if (config.length !== args.length) return;
    const argvs = [];
    for (const [i, arg] of args.entries()) {
      const type = config[i].component;
      if (type === "VariableInput" && arg.type !== "SpreadElement")
        argvs.push(input(arg));
      else if (type === "NumberInput" && arg.type === "NumericLiteral")
        argvs.push(arg.value);
      else return;
    }
    return node(name, { ...meta, argvs, subCommand: name });
  }
  function statements(body, reuse, nested = false) {
    const result = [];
    for (const statement of body) {
      if (statement.type === "EmptyStatement") continue;
      const original = reuse(text(statement));
      if (original) {
        result.push(original);
        continue;
      }
      // Only lift declarations when the workflow compiler preserves lexical scope.
      if (
        statement.declarations?.length === 1 &&
        ((!nested && statement.kind === "let") ||
          (nested && statement.kind === "var"))
      ) {
        const { id, init } = statement.declarations[0];
        const call = id.type === "Identifier" && callNode({ expression: init });
        if (call) {
          result.push({ ...call, outputVariable: { name: id.name } });
          continue;
        }
      }
      if (statement.type === "ReturnStatement" && find("return")) {
        const arg = statement.argument;
        const returnValue =
          arg?.type === "StringLiteral"
            ? newVarInputVal("str", arg.value)
            : newVarInputVal("var", arg ? text(arg) : "");
        result.push(
          node("return", {
            code: "return " + (arg ? text(arg) : ""),
            argvs: { returnValue },
          })
        );
        continue;
      }
      const block = parseControl(statement, {
        text,
        node,
        parseBody: (items) => statements(items, reuse, true),
      });
      if (block) {
        result.push(...block);
        continue;
      }
      const code = text(statement);
      result.push(
        callNode(statement) || node("injectJs", { code, argvs: [code] })
      );
    }
    return result;
  }
  function flow(name, block, params = [], async = false) {
    const old = previous.find((f) => f.name === name);
    const body = [...block.directives, ...block.body];
    const customVariables = params.map((p) => ({
      name: p.name,
      type: "param",
    }));
    while (body[0]?.kind === "let" && body[0].declarations?.length === 1) {
      const { id, init } = body[0].declarations[0];
      if (
        id.type !== "Identifier" ||
        !init ||
        !["StringLiteral", "BooleanLiteral", "NumericLiteral"].includes(
          init.type
        )
      )
        break;
      customVariables.push({ name: id.name, type: "var", value: text(init) });
      body.shift();
    }
    const commands = restoreLayout(statements(body, previousSteps(old)), old);
    return {
      name,
      id: name === "main" ? "main" : old?.id || getUniqueId(),
      label: old?.label || (name === "main" ? "主流程" : name),
      async,
      commands,
      customVariables,
    };
  }
  const items = ast.program.body.filter((n) => n.type !== "EmptyStatement");
  const last = items.at(-1)?.expression,
    functions = items.slice(0, -1);
  const wrapped =
    !ast.program.directives.length &&
    last?.type === "CallExpression" &&
    last.callee.name === "main" &&
    !last.arguments.length &&
    functions.some((f) => f.id?.name === "main") &&
    functions.every(
      (f) =>
        f.type === "FunctionDeclaration" &&
        !f.generator &&
        f.params.every((p) => p.type === "Identifier")
    );
  if (!wrapped)
    return [flow("main", ast.program, [], /\bawait\b/.test(source))];
  return functions
    .map((f) => {
      const old = previous.find((o) => o.name === f.id.name);
      if (
        old &&
        generateCode(old)
          .split("\n")
          .slice(1)
          .join("\n")
          .startsWith(text(f) + ";")
      )
        return old;
      return flow(f.id.name, f.body, f.params, f.async);
    })
    .sort((a, b) => Number(b.id === "main") - Number(a.id === "main"));
}
