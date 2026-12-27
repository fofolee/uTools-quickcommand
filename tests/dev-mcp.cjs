// node tests/dev-mcp.cjs start 后重新加载 dev 插件。密钥仅本机有效，stop 可提前撤销。
const fs = require("fs");
const path = require("path");
const http = require("http");
const file = path.join(require("os").homedir(), ".qc-dev-mcp");
const host = "127.0.0.1";
const port = 3502;
const lifetime = 60 * 60 * 1000;

if (require.main === module) {
  if (process.argv[2] === "start") {
    fs.rmSync(file, { force: true });
    fs.writeFileSync(file, require("crypto").randomBytes(32).toString("hex"), {
      flag: "wx",
      mode: 0o600,
    });
    console.log(
      `重新加载开发版后连接 http://${host}:${port}/mcp，x-mcp-key 见 ${file}，有效期 1 小时`
    );
  } else if (process.argv[2] === "stop") {
    fs.rmSync(file, { force: true });
  } else console.log("node tests/dev-mcp.cjs start|stop");
}

function readKey() {
  try {
    if (Date.now() - fs.statSync(file).mtimeMs >= lifetime) return;
    const key = fs.readFileSync(file, "utf8");
    if (/^[a-f0-9]{64}$/.test(key)) return key;
  } catch {
    /* 未启用 */
  }
}

// 仅实现无状态 Streamable HTTP 的工具调用，不暴露通用 JS 执行入口。
module.exports = (withPermissionCheck) => {
  const key = readKey();
  if (!key) return;
  const tools = Object.entries(require("../plugin/plugin.json").tools).map(
    ([name, definition]) => ({ name, ...definition })
  );
  const handlers = new Map(
    tools.map(({ name }) => [name, withPermissionCheck(name)])
  );

  const server = http.createServer(async (req, res) => {
    const end = (status, body) =>
      res
        .writeHead(status, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        })
        .end(JSON.stringify(body));
    const headers = req.headers;
    if (
      headers.host !== `${host}:${port}` ||
      headers.origin !== undefined ||
      headers["x-mcp-key"] !== key ||
      readKey() !== key
    )
      return end(403);
    if (req.url !== "/mcp") return end(404);
    if (req.method !== "POST") return end(405);
    if (headers["content-type"]?.split(";")[0] !== "application/json")
      return end(415);
    let id = null;
    const error = (code, message) =>
      end(200, { jsonrpc: "2.0", id, error: { code, message } });
    const reply = (result) => end(200, { jsonrpc: "2.0", id, result });
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 2 ** 20) return end(413);
        chunks.push(chunk);
      }
      const rpc = JSON.parse(Buffer.concat(chunks).toString());
      if (rpc?.jsonrpc !== "2.0" || typeof rpc.method !== "string")
        return error(-32600, "Invalid Request");
      if (rpc.id === undefined) return end(202);
      id = rpc.id;
      const params = rpc.params || {};
      switch (rpc.method) {
        case "initialize":
          return reply({
            protocolVersion:
              params.protocolVersion === "2025-03-26"
                ? params.protocolVersion
                : "2025-06-18",
            capabilities: { tools: {} },
            serverInfo: { name: "quickcommand-dev", version: "1.0.0" },
          });
        case "ping":
          return reply({});
        case "tools/list":
          return reply({ tools });
        case "tools/call": {
          const handler = handlers.get(params.name);
          if (!handler) return error(-32602, "Unknown tool");
          const result = await handler(params.arguments);
          return reply({
            content: [{ type: "text", text: JSON.stringify(result) }],
            isError: !result.ok,
          });
        }
        default:
          return error(-32601, "Method not found");
      }
    } catch (e) {
      return error(
        e instanceof SyntaxError ? -32700 : -32603,
        "Invalid JSON or tool result"
      );
    }
  });
  server.on("error", (e) => console.error("MCP 调试服务启动失败", e.message));
  server.listen(port, host, () => {
    const timer = setInterval(() => {
      if (readKey() !== key) server.close();
    }, 2000);
    server.once("close", () => clearInterval(timer));
    window.addEventListener("unload", () => server.close(), { once: true });
  });
};
