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
  const text = (n) => source.slice(n.start, n.end);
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
    if (!def || def.isExpression || def.isControlFlow) return;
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
  function statements(body) {
    const result = [];
    for (const statement of body) {
      if (statement.type === "EmptyStatement") continue;
      const conditional = statement.type === "IfStatement";
      if (conditional || statement.type === "WhileStatement") {
        const value = conditional ? "condition" : "while",
          chainId = getUniqueId();
        function branch(commandType, test) {
          const argvs = test ? { condition: text(test) } : {};
          const template = find(value).subCommands.find(
            (c) => c.value === commandType
          ).codeTemplate;
          result.push(
            node(value, {
              chainId,
              commandType,
              argvs,
              code: template.replace("${condition}", () => argvs.condition),
            })
          );
        }
        function contents(block) {
          result.push(
            ...statements(
              block.type === "BlockStatement" ? block.body : [block]
            )
          );
        }
        branch(conditional ? "if" : "while", statement.test);
        contents(statement.consequent || statement.body);
        let alt = statement.alternate;
        while (alt?.type === "IfStatement") {
          branch("else if", alt.test);
          contents(alt.consequent);
          alt = alt.alternate;
        }
        if (alt) {
          branch("else");
          contents(alt);
        }
        branch("end");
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
    const commands = statements([...block.directives, ...block.body]);
    return {
      name,
      id: name === "main" ? "main" : old?.id || getUniqueId(),
      label: old?.label || (name === "main" ? "主流程" : name),
      async,
      commands,
      customVariables: params.map((p) => ({ name: p.name, type: "param" })),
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
