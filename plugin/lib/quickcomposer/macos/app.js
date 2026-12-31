const { commands, invoke } = require("../../swift");
module.exports = {
  ...commands(
    "app",
    "getFrontmost getRunningApps launch quit hide show minimize maximize getWindows"
  ),
  async getScriptDictionary(appName) {
    let xmlContent;
    try {
      xmlContent = await invoke("app.dictionary", { args: [appName] });
    } catch (e) {
      if (!e.message.includes("sdef")) throw e;
      return { commands: [], properties: [], error: "该应用程序没有脚本字典" };
    }
    try {
      // 使用正则表达式提取命令和属性的详细信息
      const commands = [];
      const properties = [];

      // 匹配命令及其描述
      const commandRegex =
        /<command.*?name="([^"]+)".*?(?:description="([^"]*)")?.*?>([\s\S]*?)<\/command>/g;
      let match;
      while ((match = commandRegex.exec(xmlContent)) !== null) {
        const name = match[1];
        const description = match[2] || "";
        const content = match[3];

        // 解析参数
        const parameters = [];
        const paramRegex =
          /<parameter.*?name="([^"]+)".*?(?:description="([^"]*)")?.*?type="([^"]+)".*?(?:optional="([^"]+)")?/g;
        let paramMatch;
        while ((paramMatch = paramRegex.exec(content)) !== null) {
          parameters.push({
            name: paramMatch[1],
            description: paramMatch[2] || "",
            type: paramMatch[3],
            optional: paramMatch[4] === "yes",
          });
        }

        // 解析返回值
        const resultRegex =
          /<result.*?type="([^"]+)".*?(?:description="([^"]*)")?/;
        const resultMatch = content.match(resultRegex);
        const result = resultMatch
          ? {
              type: resultMatch[1],
              description: resultMatch[2] || "",
            }
          : null;

        commands.push({
          name,
          description,
          parameters,
          result,
          usage: `tell application "${appName}" to ${name}${
            parameters.length
              ? " " + parameters.map((p) => p.name).join(" ")
              : ""
          }`,
        });
      }

      // 匹配属性及其描述
      const propertyRegex =
        /<property.*?name="([^"]+)".*?(?:description="([^"]*)")?.*?(?:access="([^"]*)")?.*?type="([^"]+)".*?>/g;
      while ((match = propertyRegex.exec(xmlContent)) !== null) {
        properties.push({
          name: match[1],
          description: match[2] || "",
          access: match[3] || "read/write",
          type: match[4],
          usage: `tell application "${appName}" to get ${match[1]}`,
        });
      }

      return {
        commands,
        properties,
        summary: {
          totalCommands: commands.length,
          totalProperties: properties.length,
          hasScriptingSupport: true,
        },
      };
    } catch (e) {
      console.error("Error getting script dictionary:", e);
      return {
        commands: [],
        properties: [],
        error: e.message,
      };
    }
  },
};
