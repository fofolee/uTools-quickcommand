import * as t from "@babel/types";
import generator from "@babel/generator";
import { parse, parseExpression } from "@babel/parser";
const options = {
  allowAwaitOutsideFunction: true,
  allowReturnOutsideFunction: true,
};
export const print = (ast) =>
  (generator.default || generator)(ast, { jsescOption: { minimal: true } })
    .code;
export const program = (source) => parse(source, options).program;
export const expr = (source) => parseExpression(String(source), options);
export function identifier(name) {
  if (!t.isValidIdentifier(name)) throw Error("无效标识符 " + name);
  return t.identifier(name);
}
function segments(path) {
  if (!path) return [];
  const suffix = String(path);
  const parts = suffix.match(
    /(?:^|\??\.)[\p{L}$_][\p{L}\d_$]*|(?:\?\.)?\[(?:\d+|"(?:[^"\\]|\\.)*")\]/gu
  );
  if (!parts || parts.join("") !== suffix) throw Error("字段路径无效 " + path);
  return parts.map((part) => {
    const optional = part.startsWith("?.");
    const key = part.replace(/^\??\./, "");
    const index = key.startsWith("[");
    const name = index
      ? key[1] === '"'
        ? JSON.parse(key.slice(1, -1))
        : Number(key.slice(1, -1))
      : key;
    return { name, index, optional };
  });
}
export function fieldValue(data, path) {
  for (const { name } of segments(path)) {
    if (data == null || !Object.hasOwn(data, name)) return undefined;
    data = data[name];
  }
  return data;
}
export function member(base, path, safe = false) {
  let chain = false;
  for (const field of segments(path)) {
    const { name, index } = field;
    const optional = safe || field.optional;
    chain ||= optional;
    const property = index ? t.valueToNode(name) : t.identifier(name);
    // Keep subsequent accesses within the same short-circuiting chain.
    base = chain
      ? t.optionalMemberExpression(base, property, index, optional)
      : t.memberExpression(base, property, index);
  }
  return base;
}
export const declare = (name, init, kind = "let") =>
  t.variableDeclaration(kind, [t.variableDeclarator(identifier(name), init)]);
export const assign = (name, value) =>
  t.expressionStatement(t.assignmentExpression("=", identifier(name), value));
export const omitted = (x) =>
  !x ||
  x.type === "omit" ||
  (x.type === "expression" && !String(x.value).trim());
export function value(input, ports) {
  if (input?.type === "reference") {
    if (!input.source) throw Error("请选择引用来源");
    const bound = ports.get(input.source);
    if (!bound) throw Error("找不到上游输出，请重新选择输入");
    const result = member(
      expr(bound.symbol),
      input.path,
      input.safe || input.fallback !== undefined
    );
    return input.fallback === undefined
      ? result
      : t.logicalExpression("??", result, t.valueToNode(input.fallback));
  }
  if (input?.type === "template")
    return input.parts.reduce(
      (out, part) =>
        t.binaryExpression(
          "+",
          out,
          typeof part === "string"
            ? t.stringLiteral(part)
            : t.logicalExpression("??", value(part, ports), t.stringLiteral(""))
        ),
      t.stringLiteral("")
    );
  if (input?.type === "expression") return expr(input.value);
  if (input?.type === "object" && input.value.__varInputVal__?.value === true)
    throw Error("输入仍包含内部变量包装，请直接填写值或引用");
  if (input?.type === "object")
    return t.objectExpression(
      Object.entries(input.value)
        .filter(([, v]) => !omitted(v))
        .map(([k, v]) => t.objectProperty(t.stringLiteral(k), value(v, ports)))
    );
  if (input?.type === "array")
    return t.arrayExpression(input.value.map((v) => value(v, ports)));
  if (input?.type !== "literal") throw Error("请设置输入值");
  return t.valueToNode(input.value);
}
export function test(rule, ports) {
  const left = value(rule.left, ports);
  if (rule.operator === "empty" || rule.operator === "nonempty") {
    const length = t.optionalMemberExpression(
      left,
      identifier("length"),
      false,
      true
    );
    return t.unaryExpression(
      "!",
      rule.operator === "empty" ? length : t.unaryExpression("!", length)
    );
  }
  if (rule.operator === "truthy") return left;
  if (rule.operator === "falsy") return t.unaryExpression("!", left);
  return t.binaryExpression(rule.operator, left, value(rule.right, ports));
}
