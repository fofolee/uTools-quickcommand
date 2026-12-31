// 开发启动及打包时从 Monaco 类型生成索引，运行时无需 TypeScript。
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

// 在合并空白前按 TypeScript 词法去掉注释，保留字符串里的 //、空格等。
function declaration(node) {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    node.getText()
  );
  let text = "";
  let space = false;
  for (
    let token = scanner.scan();
    token !== ts.SyntaxKind.EndOfFileToken;
    token = scanner.scan()
  ) {
    if (token <= ts.SyntaxKind.LastTriviaToken) {
      space = true;
    } else {
      if (space && text) text += " ";
      text += scanner.getTokenText();
      space = false;
    }
  }
  return text.replace(/^readonly /, "").replace(/;$/, "");
}

function callPattern(node, method) {
  if (!method) return node.name.getText();
  const params = (node.parameters || node.type.parameters).map(
    (p) =>
      (p.dotDotDotToken ? "..." : "") +
      p.name.getText() +
      (p.questionToken ? "?" : "")
  );
  return node.name.getText() + "(" + params.join(",") + ")";
}

// 字段注释保留给 Monaco，单项查询时按参数或返回值路径附上。
function fieldDocs(node) {
  const docs = [];
  function visit(child, path) {
    if (ts.isParameter(child)) path = child.name.getText();
    if (ts.isPropertySignature(child)) {
      path += "." + child.name.getText();
      for (const doc of child.jsDoc || []) {
        const description = ts.getTextOfJSDocComment(doc.comment);
        if (description) docs.push(path + " " + description);
      }
    }
    child.forEachChild((next) => visit(next, path));
  }
  node.forEachChild((child) => visit(child, "返回值"));
  return docs;
}

function buildApiIndex() {
  const index = {};
  for (const file of [
    "utools.api",
    "quickcommand.api",
    "quickcomposer",
    "electron",
  ]) {
    const source = fs.readFileSync(
      path.join(__dirname, "../src/plugins/monaco/types", file + ".d.ts"),
      "utf8"
    );
    const ast = ts.createSourceFile(
      file + ".d.ts",
      source,
      ts.ScriptTarget.Latest,
      true
    );
    const interfaces = ast.statements.filter(ts.isInterfaceDeclaration);
    const members = (type) => {
      if (ts.isTypeLiteralNode(type)) return type.members;
      if (!ts.isTypeReferenceNode(type)) return [];
      return interfaces
        .filter((i) => i.name.text === type.typeName.getText())
        .flatMap((i) => [...i.members]);
    };
    function walk(prefix, type) {
      for (const node of members(type)) {
        if (!node.name || (!node.type && !ts.isMethodSignature(node))) continue;
        const name = prefix + "." + node.name.getText();
        const method =
          ts.isMethodSignature(node) || ts.isFunctionTypeNode(node.type);
        const nested =
          !method &&
          node.name.text !== "enterData" &&
          members(node.type).length > 0;
        const signature = nested ? name : prefix + "." + declaration(node);
        const header = (node.jsDoc || [])
          .map((d) =>
            d
              .getText()
              .replace(/^\/\*\*|\*\/$/g, "")
              .replace(/^\s*\* ?/gm, "")
              .trim()
          )
          .join("\n");
        const doc = [header, ...(method ? fieldDocs(node) : [])]
          .filter(Boolean)
          .join("\n");
        const entry = (index[name] ||= {
          signatures: [],
          calls: [],
          docs: [],
          method,
        });
        const call = callPattern(node, method);
        if (!entry.calls.includes(call)) entry.calls.push(call);
        if (!entry.signatures.includes(signature))
          entry.signatures.push(signature);
        if (doc && !entry.docs.includes(doc)) entry.docs.push(doc);
        if (nested && prefix.split(".").length < 4) walk(name, node.type);
      }
    }
    for (const statement of ast.statements.filter(ts.isVariableStatement)) {
      for (const variable of statement.declarationList.declarations)
        if (variable.name.text === file.split(".")[0])
          walk(variable.name.text, variable.type);
    }
  }
  const dest = path.join(__dirname, "../plugin/lib/mcp/apiIndex.json");
  const json = JSON.stringify(index);
  if (!fs.existsSync(dest) || fs.readFileSync(dest, "utf8") !== json)
    fs.writeFileSync(dest, json);
}
module.exports = buildApiIndex;
if (require.main === module) buildApiIndex();
