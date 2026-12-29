import { parse } from "@babel/parser";

// 静态分析不能执行待审脚本。只展开字面量和已知常量，遇到动态值留给真实输出检查。
function staticOutput(cmd) {
  const constants = new Map();
  function text(node) {
    if (node?.type === "StringLiteral") return node.value;
    if (node?.type === "Identifier") return constants.get(node.name);
    if (node?.type === "TemplateLiteral" && !node.expressions.length)
      return node.quasis[0].value.cooked;
  }
  const result = [];
  for (const stmt of parse(cmd, { allowReturnOutsideFunction: true }).program
    .body) {
    if (stmt.type === "VariableDeclaration" && stmt.kind === "const") {
      for (const decl of stmt.declarations)
        if (decl.id.type === "Identifier")
          constants.set(decl.id.name, text(decl.init));
    }
    const call = stmt.expression;
    if (
      call?.type === "CallExpression" &&
      call.callee.object?.name === "console" &&
      call.callee.property?.name === "log"
    ) {
      const value = text(call.arguments[0]);
      if (typeof value === "string") result.push(value);
    }
  }
  return result;
}

export function checkHtml(command, output) {
  const direct = command.program === "html";
  if (!direct && command.output !== "html") return;
  let pages;
  if (output) pages = output.filter((v) => typeof v === "string");
  else if (direct) pages = [command.cmd];
  else if (["javascript", "quickcommand"].includes(command.program)) {
    try {
      pages = staticOutput(command.cmd);
    } catch {
      pages = [];
    }
  }
  if (!pages?.length)
    return { syntax: "动态 HTML 需运行后检查内嵌脚本", errors: [] };
  const errors = [];
  let index = 0;
  for (const html of pages) {
    // template 内容不挂到页面，避免资源加载、事件和用户代码执行。
    const template = document.createElement("template");
    template.innerHTML = html;
    for (const script of template.content.querySelectorAll(
      "script:not([src])"
    )) {
      const type = script.type.trim().toLowerCase().split(";")[0];
      if (
        type &&
        !/^(?:module|(?:text|application)\/(?:java|ecma)script)$/.test(type)
      )
        continue;
      index++;
      try {
        parse(script.textContent, {
          sourceType: type === "module" ? "module" : "script",
        });
      } catch (e) {
        const { line, column } = e.loc || {};
        const path = "html.script[" + index + "]";
        errors.push({
          path,
          line,
          column: column + 1,
          error:
            path +
            " 第" +
            line +
            "行第" +
            (column + 1) +
            "列：" +
            e.message.replace(/\s*\(\d+:\d+\)$/, "") +
            "。若由模板生成，请检查换行与反斜杠转义。",
        });
      }
    }
  }
  return {
    syntax: "已静态检查 " + index + " 段 HTML 内嵌脚本，不含外部资源",
    errors,
  };
}
