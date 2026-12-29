// 开发启动及打包时从 Monaco 类型生成索引，运行时无需 TypeScript。
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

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
        const signature = nested
          ? name
          : prefix +
            "." +
            node
              .getText()
              .replace(/^readonly /, "")
              .replace(/\s+/g, " ")
              .replace(/;$/, "");
        const doc = (node.jsDoc || [])
          .map((d) =>
            d
              .getText()
              .replace(/^\/\*\*|\*\/$/g, "")
              .replace(/^\s*\* ?/gm, "")
              .trim()
          )
          .join("\n");
        const entry = (index[name] ||= { signatures: [], docs: [], method });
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
