/**
 * uTools MCP 服务的端到端自检：打一遍 initialize / tools/list / 增删改查
 *
 * 用法：node tests/mcp-smoke.mjs http://127.0.0.1:3501/mcp <x-mcp-key>
 * 端口和 key 在 uTools 设置 → MCP 服务 里。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
const [
  url,
  key = url === "http://127.0.0.1:3502/mcp"
    ? readFileSync(homedir() + "/.qc-dev-mcp", "utf8")
    : undefined,
] = process.argv.slice(2);
if (!url || !key) {
  console.error("用法：node tests/mcp-smoke.mjs <mcp-url> <x-mcp-key>");
  process.exit(1);
}

let sessionId = null;
let nextId = 1;
let allTools = [];

const call = async (method, params) => {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "x-mcp-key": key,
      ...(sessionId ? { "mcp-session-id": sessionId } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
  const newSession = res.headers.get("mcp-session-id");
  if (newSession) sessionId = newSession;
  const text = await res.text();
  if (!res.ok)
    throw new Error(`${method} HTTP ${res.status}: ${text.slice(0, 200)}`);
  const payload = text
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .join("");
  const parsed = JSON.parse(payload || text);
  if (parsed.error)
    throw new Error(`${method} 返回错误：${JSON.stringify(parsed.error)}`);
  return parsed.result;
};

const callTool = async (bareName, args = {}) => {
  // uTools 会给工具名加上插件前缀，tools/call 必须用完整名字
  const tool = allTools.find(
    (t) => t.name === bareName || t.name.endsWith("_" + bareName)
  );
  const result = await call("tools/call", {
    name: tool ? tool.name : bareName,
    arguments: args,
  });
  const text = (result.content || []).map((c) => c.text || "").join("");
  try {
    return JSON.parse(text);
  } catch (e) {
    return { raw: text, isError: result.isError };
  }
};

await call("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "quickcommand-smoke", version: "1" },
});
await fetch(url, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "x-mcp-key": key,
    ...(sessionId ? { "mcp-session-id": sessionId } : {}),
  },
  body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
});
console.log("✅ initialize");

const { tools } = await call("tools/list");
allTools = tools;
// 测试仅依赖 MCP 声明和返回结果。缺少删除权限时避免创建无法清理的命令。
const checked = new Set();
async function use(method, args = {}, expected = true) {
  const name = "qc_" + method;
  const result = await callTool(name, args);
  assert.equal(
    result.ok,
    expected,
    name + " " + (result.error || result.raw || "")
  );
  checked.add(name);
  console.log("✓", name, expected ? "" : result.error);
  return result;
}

const env = await use("get_environment", { includeSchema: true });
assert(env.schema.includes("quickcommand.payload"));
const api = {};
for (const [namespace, query] of [
  ["quickcommand", "解析 HTML"],
  ["utools", "深色模式"],
  ["quickcomposer", "反转字符串"],
  ["electron", "availableFormats"],
]) {
  const search = await use("api", { namespace, query });
  const { name } = search.results[0];
  const info = await use("api", { name });
  assert(info.available && info.signatures.length);
  api[namespace] = name;
}

const input = "<h1>快捷命令</h1>";
const label = "MCP自检" + Date.now();
const command = {
  program: "quickcommand",
  features: { explain: label },
  tags: [label],
  cmd: `(async()=>{
    console.log("开始提取")
    const title=${api.quickcommand}(quickcommand.payload).querySelector("h2").textContent
    await Promise.resolve()
    console.log({title,reverse:${api.quickcomposer}(title),dark:${api.utools}(),formatsSupported:Array.isArray(${api.electron}())})
  })()`,
};
await use(
  "run_command",
  { validateOnly: true, command: { ...command, cmd: "console.log(" } },
  false
);
await use("run_command", { command, validateOnly: true });
if (!["read", "write", "run", "delete"].every((k) => env.permissions[k])) {
  console.log("已验证文档和校验工具，跳过需要四项权限的端到端测试");
  process.exit(0);
}
const preview = await use("run_command", { command, input }, false);
assert.equal(preview.logs[0].args[0], "开始提取");
const list = async () => (await use("list_commands", { tag: label })).commands;
assert.equal((await list()).length, 0);
const { code } = await use("create_command", { command });
assert.match(code, /^key_/);
try {
  const original = await use("get_command", { code });
  assert(original.revision);
  assert.deepEqual(original.command.features.platform, [
    "win32",
    "linux",
    "darwin",
  ]);
  assert.equal(original.command.triggerByName, true);
  await use("run_command", { code, input }, false);
  const fixed = await use("update_command", {
    code,
    oldText: '"h2"',
    newText: '"h1"',
    revision: original.revision,
  });
  const result = await use("run_command", { code, input });
  assert.equal(result.logs.length, 2);
  assert.equal(result.output[1].reverse, "令命捷快");
  assert.equal(typeof result.durationMs, "number");
  await use(
    "update_command",
    { code, patch: { output: "text" }, revision: original.revision },
    false
  );
  const updated = await use("update_command", {
    code,
    revision: fixed.revision,
    command: {
      ...fixed.command,
      features: { ...fixed.command.features, explain: label + "改名" },
      cmd: fixed.command.cmd + "\n// changed",
    },
  });
  assert.deepEqual(updated.command.features.cmds, [label + "改名"]);
  const versions = (await use("get_versions", { code })).versions;
  const versionId = versions[1].id;
  assert.equal(
    (await use("get_versions", { code, versionId })).cmd,
    fixed.command.cmd
  );
  const restored = await use("restore_version", {
    code,
    versionId,
    revision: updated.revision,
  });
  assert.equal(restored.command.cmd, fixed.command.cmd);
  assert.equal(restored.command.features.explain, label + "改名");
  await use("run_command", { command: restored.command, input });
  const timeout = await use(
    "run_command",
    {
      command: { ...command, cmd: "quickcommand.asyncSleep(500)" },
      timeout: 80,
    },
    false
  );
  assert.match(timeout.error, /未响应/);
  await use("update_command", { codes: [code], enabled: false });
  assert.equal((await list())[0].enabled, false);
  assert(
    (await use("list_commands", { tag: label })).tags.some(
      (t) => t.tag === label
    )
  );
} finally {
  await use("delete_command", { code });
  assert.equal((await list()).length, 0);
}
assert.equal(checked.size, 10);
console.log("10 个 MCP 工具全部通过");
