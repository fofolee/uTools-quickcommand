import { control, flow, literal, reference } from "./document.js";
import { compile } from "./compile.js";

// Only expose operations with simple value inputs. Never deserialize executable
// canvas documents, expressions, or user-defined identifiers from a reply.
const operators = ["===", "!==", ">", "<", ">=", "<="];
export function flowPrompt(catalog, globals) {
  const tasks = [...catalog].map(
    ([op, { label, inputs, output }]) =>
      op +
      "(" +
      inputs
        .map((f) => f.options?.map((o) => o.value).join("|") || f.label)
        .join(",") +
      ") " +
      label +
      (output ? "" : " 无输出")
  );
  return `你是可视化编排助手。只输出 JSON 对象，禁止代码和 Markdown。
示例 {"steps":[{"op":"set","args":[[80,50]],"as":"成绩"},{"op":"each","args":[{"ref":"成绩"}],"body":[{"op":"branch","args":[{"ref":"item"},">=",60],"then":[{"op":"log","args":["及格"]}],"else":[{"op":"log","args":["未及格"]}]}]}]}
每步 op 为下列操作名，args 是严格按顺序的参数数组。参数仅限字符串、数字、布尔、基础值数组或 {"ref":"名称"}。输出可用 as 指定唯一简短名称，后续步骤按名称引用，内部步骤的输出不能在外部使用。可用初始引用：${
    globals.map((g) => g.label).join("、") || "无"
  }。
set(值) 设置变量。log(值) 显示消息。return(值) 返回结果。
branch(左值,比较符,右值) 附 then、else 步骤数组，比较符仅限 ${operators.join(
    " "
  )}。
repeat(1到1000的整数) 或 each(数组) 附 body 步骤数组，内部可引用 index，each 还可引用 item。
${tasks.join("\n")}
除 set 和有输出的操作外不要使用 as。最多 80 个步骤，嵌套最多 6 层。无法完成则只输出 {"error":"简述不支持的操作"}。`;
}
export function buildFlow(reply, catalog, globals = []) {
  let plan;
  try {
    plan = JSON.parse(
      reply
        .split("</think>")
        .pop()
        .trim()
        .replace(/^```(?:json)?\s*|\s*```$/gi, "")
    );
  } catch {
    throw Error("模型未返回有效的 JSON，请重新生成");
  }
  if (typeof plan?.error === "string") throw Error(plan.error.slice(0, 200));
  if (!plan?.steps?.length) throw Error("没有可添加的步骤");
  let count = 0;
  const primitive = (v) =>
    ["string", "number", "boolean"].includes(typeof v) &&
    (typeof v !== "number" || Number.isFinite(v));
  function sequence(steps, parent, depth = 0) {
    if (!Array.isArray(steps) || depth > 6)
      throw Error("步骤格式错误或嵌套超过 6 层");
    const scope = new Map(parent);
    function read(v) {
      if (primitive(v) || (Array.isArray(v) && v.every(primitive)))
        return literal(v);
      if (scope.has(v?.ref)) return reference(scope.get(v.ref));
      throw Error("参数无效或变量不可用：" + (v?.ref || "请检查输入"));
    }
    return steps.map((step) => {
      if (++count > 80) throw Error("单次最多生成 80 个节点");
      const { op, args, as } = step || {};
      const spec = catalog.get(op);
      const branch = op === "branch",
        loop = op === "each" || op === "repeat";
      if (!spec && !branch && !loop && !["set", "log", "return"].includes(op))
        throw Error("不支持的节点：" + op);
      const allowed = [
        "op",
        "args",
        "as",
        ...(branch ? ["then", "else"] : loop ? ["body"] : []),
      ];
      if (
        Object.keys(step).some((k) => !allowed.includes(k)) ||
        !Array.isArray(args) ||
        args.length !== (spec?.inputs.length ?? (branch ? 3 : 1))
      )
        throw Error(op + " 的参数不符合要求");
      const n = spec ? spec.create() : control(loop ? "repeat" : op);
      if (spec) {
        n.label = spec.label;
        n.inputs = args.map((v, i) => {
          const options = spec.inputs[i].options;
          if (options && !options.some((o) => o.value === v))
            throw Error(op + " 的选项无效");
          return read(v);
        });
      } else if (branch) {
        if (!operators.includes(args[1])) throw Error("不支持的比较符");
        n.sections[0].test = {
          left: read(args[0]),
          operator: args[1],
          right: read(args[2]),
        };
        n.sections[0].nodes = sequence(step.then, scope, depth + 1);
        n.sections[1].nodes = sequence(step.else ?? [], scope, depth + 1);
      } else if (loop) {
        const inner = new Map(scope).set("index", n.index.id);
        if (op === "each") {
          if (!Array.isArray(args[0]) && !args[0]?.ref)
            throw Error("遍历需要数组");
          n.mode = "array";
          n.source = read(args[0]);
          inner.set("item", n.item.id);
        } else {
          if (!Number.isInteger(args[0]) || args[0] < 1 || args[0] > 1000)
            throw Error("循环次数应在 1 到 1000 之间");
          n.count = literal(args[0]);
        }
        n.sections[0].nodes = sequence(step.body, inner, depth + 1);
      } else n.input = read(args[0]);
      if (as !== undefined) {
        if (
          !n.output ||
          typeof as !== "string" ||
          !as.trim() ||
          as.length > 40 ||
          scope.has(as) ||
          ["item", "index"].includes(as)
        )
          throw Error("输出名称重复或无效：" + as);
        n.output.label = as;
        scope.set(as, n.output.id);
      }
      return n;
    });
  }
  const draft = flow();
  draft.nodes = sequence(
    plan.steps,
    globals.map((g) => [g.label, g.id])
  );
  compile([draft]);
  return draft;
}
