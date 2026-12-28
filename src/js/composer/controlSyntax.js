import { getUniqueId } from "../common/uuid.js";

export function controlCode(template, argvs) {
  return template.replace(/\$\{(\w+)\}/g, (_, key) => argvs[key] ?? "");
}

// Match the control templates supported by the inspector. Other loop shapes stay intact as JS.
function loopShape(s, text) {
  const body = s.body;
  if (s.type === "WhileStatement")
    return ["while", { condition: text(s.test) }, body];
  if (s.type === "ForStatement") {
    if (
      s.init?.kind !== "let" ||
      s.init.declarations.length !== 1 ||
      s.test?.operator !== "<=" ||
      s.update?.operator !== "+="
    )
      return;
    const { id, init } = s.init.declarations[0];
    if (
      !init ||
      id.type !== "Identifier" ||
      s.test.left.name !== id.name ||
      s.update.left.name !== id.name
    )
      return;
    return [
      "loop",
      {
        indexVar: id.name,
        startValue: text(init),
        endValue: text(s.test.right),
        stepValue: text(s.update.right),
      },
      body,
    ];
  }
  if (s.type === "ForOfStatement" && !s.await && s.left.kind === "let") {
    const pattern = s.left.declarations[0].id,
      call = s.right;
    if (
      pattern.type !== "ArrayPattern" ||
      pattern.elements.length !== 2 ||
      pattern.elements.some((p) => p?.type !== "Identifier") ||
      call.type !== "CallExpression" ||
      call.arguments.length ||
      call.callee.computed ||
      call.callee.property?.name !== "entries"
    )
      return;
    const [index, item] = pattern.elements;
    return [
      "forEach",
      {
        indexVar: index.name,
        itemVar: item.name,
        arrayVar: text(call.callee.object),
      },
      body,
    ];
  }
  if (
    s.type === "ForInStatement" &&
    s.left.kind === "const" &&
    body.type === "BlockStatement"
  ) {
    const key = s.left.declarations[0].id,
      first = body.body[0];
    if (
      key.type !== "Identifier" ||
      first?.kind !== "const" ||
      first.declarations.length !== 1
    )
      return;
    const { id, init } = first.declarations[0];
    if (
      id.type !== "Identifier" ||
      init?.type !== "MemberExpression" ||
      !init.computed ||
      init.property.name !== key.name ||
      text(init.object) !== text(s.right)
    )
      return;
    return [
      "forIn",
      { keyVar: key.name, valueVar: id.name, objectVar: text(s.right) },
      body.body.slice(1),
    ];
  }
}

export function parseControl(s, { text, node, parseBody }) {
  const result = [],
    chainId = getUniqueId();
  let value;
  function branch(commandType, argvs = {}) {
    const cmd = node(value, { chainId, commandType, argvs });
    const template = cmd.subCommands.find(
      (c) => c.value === commandType
    ).codeTemplate;
    cmd.code = controlCode(template, argvs);
    result.push(cmd);
  }
  function contents(block) {
    const items = Array.isArray(block)
      ? block
      : block.type === "BlockStatement"
      ? block.body
      : [block];
    result.push(...parseBody(items));
  }
  if (s.type === "IfStatement") {
    value = "condition";
    branch("if", { condition: text(s.test) });
    contents(s.consequent);
    let alt = s.alternate;
    while (alt?.type === "IfStatement") {
      branch("else if", { condition: text(alt.test) });
      contents(alt.consequent);
      alt = alt.alternate;
    }
    if (alt) {
      branch("else");
      contents(alt);
    }
  } else if (
    s.type === "TryStatement" &&
    s.handler?.param?.type === "Identifier"
  ) {
    value = "tryCatch";
    branch("try");
    contents(s.block);
    branch("catch", { errorVar: s.handler.param.name });
    contents(s.handler.body);
    if (s.finalizer) {
      branch("finally");
      contents(s.finalizer);
    }
  } else if (s.type === "SwitchStatement" && s.cases.length) {
    value = "switch";
    branch("switch", { expression: text(s.discriminant) });
    for (const item of s.cases) {
      if (item.test) branch("case", { value: text(item.test) });
      else branch("default");
      for (const stmt of item.consequent) {
        if (stmt.type === "BreakStatement" && !stmt.label) branch("break");
        else contents([stmt]);
      }
    }
  } else {
    const shape = loopShape(s, text);
    if (!shape) return;
    value = shape[0];
    branch(value, shape[1]);
    contents(shape[2]);
  }
  branch("end");
  return result;
}
