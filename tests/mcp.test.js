const assert = require("node:assert/strict");
require("../scripts/buildApiIndex.cjs")();
let permissions = {};
const tools = {};
global.window = {
  utools: {
    getNativeId: () => "test",
    getAppVersion: () => "8.0.0",
    db: { get: () => ({ data: { mcpPermissions: permissions } }) },
    registerTool: (name, handler) => (tools[name] = handler),
  },
};
const {
  internal,
  TOOL_GROUPS,
  getPermissions,
} = require("../plugin/lib/mcp");
const names = internal.tools.map((t) => t.function.name).sort();
assert.equal(names.length, 16);
for (const name of ["qc_script_guide", "query_nodes", "read_canvas", "edit_canvas", "run_canvas", "qc_create_flow_command"])
  assert.equal(typeof tools[name], "function");
assert.deepEqual(Object.keys(tools).sort(), names);
assert.deepEqual(Object.values(TOOL_GROUPS).flat().sort(), names);
assert.deepEqual(getPermissions(), {
  read: true,
  write: true,
  run: "ask",
  delete: false,
});
const index = require("../plugin/lib/mcp/apiIndex.json");
for (const name of [
  "quickcommand.payload",
  "quickcommand.simulateCopy",
  "utools.ubrowser.goto",
  "quickcomposer.data.string.reverse",
  "electron.clipboard.readText",
])
  assert(index[name]?.signatures.length, name);
const { filterLite } = require("../plugin/lib/host/utoolsLite");
const restored = ["getUser", "getPluginLocalDataPath", "getPluginTempPath", "localEncrypt", "localDecrypt"];
for (const key of restored) {
  const host = { [key]: () => key };
  assert.equal(filterLite(host)[key](), key);
  assert.equal(filterLite(Object.getOwnPropertyDescriptors(host))[key].value(), key);
  assert(index["utools." + key]?.signatures.length, key);
}
for (const key of [
  "getFeatures", "onDbPull", "db", "dbStorage", "dbCryptoStorage",
  "openPurchase", "isPurchasedUser", "fetchUserPayments", "fetchUserServerTemporaryToken",
  "requestSchedule", "removeSchedule", "getSchedules", "onScheduleTrigger",
  "onPluginReady", "onPluginDetach", "registerTool", "sendToParent"
]) {
  const host = { copyText() {}, get [key]() { throw Error("不可读取 " + key); } };
  assert.deepEqual(Object.keys(filterLite(host)), ["copyText"]);
  assert.deepEqual(Object.keys(filterLite(Object.getOwnPropertyDescriptors(host))), ["copyText"]);
  assert(!Object.keys(index).some(n=>n.split(".").slice(0,2).join(".")==="utools."+key),key);
}
assert(!index["electron.app.quit"]);
assert(!index["quickcommand.askAIAgent"]);

// 主界面和编辑器可以同时请求同名工具，结果应留在发起调用的会话。
async function testAgentScopes() {
  const { chatAgent } = require("../plugin/lib/ai");
  const requests = [];
  global.utools = window.utools;
  window.utools.ai = ({ tools }) =>
    new Promise((resolve) =>
      requests.push({ name: tools[0].function.name, resolve })
    );
  const invoke = (scope) =>
    chatAgent(
      {
        prompt: "测试",
        tools: internal.tools.filter((t) => t.function.name === "qc_api"),
      },
      { apiType: "utools", model: "test" },
      { scope, executeTool: () => ({ scope }) }
    );
  const editor = invoke("editor");
  const management = invoke("management");
  // 发送前异步检查上下文，等两次请求都完成预处理。
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 2);
  assert.equal((await tools[requests[0].name]({})).scope, "editor");
  requests[0].resolve();
  assert((await editor).success);
  assert.equal((await tools[requests[1].name]({})).scope, "management");
  requests[1].resolve();
  assert((await management).success);
  const image = "data:image/jpeg;base64,YWJj";
  let received;
  window.utools.ai = async ({ messages }) => {
    received = messages[0].content;
    return { content: "图片响应" };
  };
  const reply = await chatAgent({ prompt:"识图", images:[image] },{ apiType:"utools",model:"test" });
  assert.equal(received[1].image_url.url, image);
  assert.equal(reply.result, "图片响应");
  const rounds = [];
  window.utools.ai = async ({ messages, tools }) => {
    rounds.push({ messages, tools });
    return { content: rounds.length === 1 ? "已完成清洗" : "输出结果" };
  };
  const resumed = await chatAgent(
    {
      prompt: "继续",
      context: [{ role: "user", content: "旧".repeat(5000) }],
      tools: internal.tools.filter((t) => t.function.name === "qc_api"),
    },
    { apiType: "utools", model: "test", contextK: 8 }
  );
  assert.equal(resumed.result, "输出结果");
  assert.equal(rounds[0].tools.length, 0);
  assert.equal(rounds[1].tools.length, 1);
  assert(rounds[1].messages[0].content.includes("已完成清洗"));
  console.log("主界面与编辑器 AI 工具并发隔离和图片传入通过");
}

async function test() {
  permissions = { read: false, write: false, run: false };
  for (const name of names.filter((n) => !TOOL_GROUPS.public.includes(n))) {
    const result = await internal.call(name, {});
    assert.match(result.error, /权限/);
    assert.deepEqual(result, await tools[name]({}));
  }
  const command = {
    program: "quickcommand",
    features: { explain: "测试" },
    cmd: "console.log(1)",
  };
  const validate = (command) =>
    internal.call("qc_run_command", { command, validateOnly: true });
  for (const params of [
    { command },
    { command, validateOnly: "true" },
    { code: "test" },
    { command, code: "test", validateOnly: true },
    { code: "test", validateOnly: true },
  ])
    assert.equal((await tools.qc_run_command(params)).ok, false);
  assert.equal(
    (await internal.call("qc_api", { query: "复制", name: "utools.copyText" }))
      .ok,
    false
  );
  permissions = { read: false, write: true, run: false };
  for (const params of [
    { code: "test", enabled: true, patch: {} },
    { codes: ["test"], code: "test", enabled: false },
    { code: "test", command, patch: {} },
  ])
    assert.equal((await tools.qc_update_command(params)).ok, false);
  const result = await validate(command);
  assert.equal(result.ok, true);
  assert.equal(result.command.features.code, undefined);
  assert.deepEqual(result.command.features.cmds, ["测试"]);
  for (const draft of [
    { ...command, cmd: "console.log(" },
    { ...command, output: "terminal" },
    {
      ...command,
      features: { explain: "测试", cmds: [{ type: "regex", match: "[" }] },
    },
    {
      ...command,
      features: { explain: "测试", mainPush: true, cmds: [{ type: "img" }] },
    },
  ])
    assert.equal((await validate(draft)).ok, false);
  console.log("MCP 内部接口、声明、权限和校验通过");
  const { agentCall } = require("../src/js/ai/agentRun");
  const snippet = { program: "javascript", code: "console.log(6 * 7)", reason: "计算" };
  const run = (approve) => agentCall(internal, "run_snippet", snippet, approve);
  assert.match((await run(() => true)).error, /权限/);
  assert.equal(getPermissions().run, "deny");
  for (const key of restored) window.utools[key] = () => key;
  window.getuToolsLite = () => filterLite(window.utools);
  const mcpApi = require("../plugin/lib/mcp/api");
  window.quickcommand = { runCode: () => {} };
  window.quickcomposer = {system:{os:require('../plugin/lib/quickcomposer/system/os')}};
  for (const key of restored)
    assert.equal(mcpApi.get({ name: "utools." + key }).available, true, key);
  assert.equal(mcpApi.get({ name: "quickcommand.runCode" }).available, true);
  assert.equal((await internal.call("qc_get_environment")).scriptGuide, undefined);
  const profile = { envPath: "  /test-secret-do-not-send  ", alias: "alias python=hidden" };
  const info = require("../plugin/lib/mcp/interpreters").describe({db:{get:()=>({data:profile})},getNativeId:()=>"test"});
  assert.equal(info.aliasConfigured,true);
  assert.equal(info.interpreters.python.onPath,false);
  assert(!JSON.stringify(info).includes("test-secret"));
  assert(!JSON.stringify(info).includes("hidden"));
  assert.match((await tools.qc_get_environment({probe:"python"})).error,/权限/);
  const env = await tools.qc_script_guide({ includeSchema: true });
  assert.ok(env.schema && env.permissions);
  const workflow = env.scriptGuide.usage.join("\n");
  assert.match(workflow, /qc_run_command.*临时/);
  assert.match(workflow, /AppleScript.*UIA/);
  assert.match(workflow, /uBrowser.*CDP/);
  assert(!workflow.includes("run_snippet"));
  assert.equal((await tools.qc_get_environment({ includeScriptGuide: true })).scriptGuide, undefined);
  assert.match(env.scriptGuide.catalog, /\npayload 当前命令输入/);
  assert.equal(env.scriptGuide.signatures, undefined);
  assert.ok(!env.scriptGuide.catalog.includes("showInputBox"));
  const editor = (await internal.call("qc_script_guide", {})).scriptGuide;
  assert.deepEqual(editor.catalog, env.scriptGuide.catalog);
  assert.ok(env.schema.includes(editor.widget));
  assert.ok(env.schema.includes(editor.command));
  assert.equal(env.scriptGuide.command, undefined);
  assert.match(editor.command, /命中的关键词本身/);
  assert.match(editor.command, /仅替换 {{input}}/);
  for (const item of Object.values(require("../plugin/lib/command/specialVars")))
    assert.ok(editor.command.includes(item.label), item.name);
  const reverse = JSON.parse(env.schema.split("## 示例一：JavaScript 脚本命令")[1].split("## 示例二")[0]);
  assert.deepEqual(reverse.features.cmds, [{ type: "over" }]);
  assert.ok((await tools.qc_run_command({ command: reverse, validateOnly: true })).ok);
  assert.match(editor.constraints, /quickcomposer\.system\.os/);
  assert.match(editor.catalog, /quickcomposer\.system\.os\n[\s\S]*memory\(type\?\) 获取内存信息/);
  assert.match(editor.catalog, /cpus\(format\?\)/);
  const { scriptGuideOptions } = require("../src/js/ai/agentRun");
  const { toolContent } = require("../plugin/lib/ai/agentContext");
  const full = (await tools.qc_script_guide({detail:"full"})).scriptGuide;
  assert.ok(full.signatures.includes(index["quickcommand.payload"].signatures[0]));
  assert.ok(!full.catalog);
  for (const entry of Object.values(index)) {
    if (!entry.method) continue;
    assert.ok(entry.docs[0] && entry.calls.length);
    for (const sig of entry.signatures) assert.doesNotMatch(sig, /\/[*\/]/);
  }
  assert.match(mcpApi.get({ name: "quickcomposer.math.geometry.circle" }).documentation, /返回值.area 面积/);
  const html = (await internal.call("qc_script_guide", scriptGuideOptions({}, "html"))).scriptGuide;
  assert.ok(html.signatures.some(s => s.startsWith("quickcomposer.system.os.memory(")));
  assert.ok(html.signatures.every(s => /^(quickcommand\.|utools\.|quickcomposer\.system\.os\.)/.test(s)));
  assert.match(html.catalog, /memory 获取内存信息/);
  full.signatures.push("x".repeat(20000));
  assert.deepEqual(JSON.parse(toolContent("qc_script_guide", {scriptGuide:full})).scriptGuide, full);
  const directory = "目录".repeat(9000);
  const plan = JSON.parse(toolContent("read_canvas", {guide:directory, canvas:"x".repeat(25000)}));
  assert.ok(plan.truncated && plan.guide === directory);
  const small = mcpApi.scriptGuide(scriptGuideOptions({contextK:32}));
  assert.match(small.catalog, /memory/);
  assert.doesNotMatch(small.catalog, /获取内存信息/);
  assert.doesNotMatch(mcpApi.scriptGuide(scriptGuideOptions({contextK:8})).catalog, /memory/);
  assert.ok(!small.signatures && small.catalog.includes("quickcomposer.system.os"));
  const batch = await internal.call("qc_api", {
    names: ["quickcommand.runCode", "quickcommand.runCode", "utools.db.get"],
  });
  assert.equal(batch.results.length, 2);
  assert.deepEqual(batch.results[0].signatures, index["quickcommand.runCode"].signatures);
  assert.equal(batch.results[1].available, false);
  const search = await internal.call("qc_api", { query: "quickcommand.runCode" });
  assert.deepEqual(search.results[0].signatures, batch.results[0].signatures);
  for (const args of [{ names: [] }, { names: ["x"], query: "x" }, { names: Array(13).fill("x") }])
    assert.equal((await internal.call("qc_api", args)).ok, false);
  const params = { command };
  const neverAsk = () => { throw Error("不应请求确认"); };
  permissions.run = "deny";
  assert.match((await run(neverAsk)).error, /权限/);
  assert.match((await internal.call("qc_run_command", params, neverAsk)).error, /权限/);
  assert.equal((await validate(command)).ok, true);
  permissions.run = "ask";
  assert.equal((await tools.qc_get_environment()).permissions.run, false);
  assert.equal((await internal.call("qc_get_environment")).permissions.run, true);
  assert.match((await tools.qc_run_command({ ...params, approved: true })).error, /禁止执行/);
  assert.match((await tools.qc_run_command({ code: "saved" })).error, /禁止执行/);
  assert.equal((await tools.qc_run_command({ ...params, validateOnly: true })).ok, true);
  assert.match((await run(() => false)).error, /未获准/);
  assert.match((await internal.call("qc_run_command", params)).error, /未获准/);
  assert.match((await run(() => { permissions.run = "deny"; return true; })).error, /未获准/);
  permissions.run = "ask";
  window.qcBridge = {
    runCommand({ cmd, features }) {
      assert.equal(features.code, undefined);
      const output = require("child_process").execFileSync(process.execPath, ["-e", cmd]);
      return { ok: true, output: output.toString().trim() };
    },
  };
  assert.match((await tools.qc_get_environment({probe:"javascript"})).error,/禁止执行/);
  const version = await agentCall(internal,"qc_get_environment",{probe:"javascript"},({command})=>command.program==="javascript");
  assert.equal(version.probe.version, process.versions.node);
  assert.equal((await run(() => true)).output, "42");
  assert.equal((await internal.call("qc_run_command", params, () => true)).output, "1");
  permissions.run = true;
  assert.equal(getPermissions().run, "allow");
  permissions.run = "allow";
  assert.equal((await run(neverAsk)).output, "42");
  assert.equal((await tools.qc_run_command(params)).output, "1");
  assert.equal((await tools.qc_get_environment()).permissions.run, true);
  delete window.qcBridge;
  await testAgentScopes();
  await require("./iconProviders.test")();
  await require("./icons8.test")();
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
