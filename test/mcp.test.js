const assert = require("node:assert/strict");
require("../scripts/buildApiIndex.cjs")();
let permissions = {};
const tools = {};
global.window = {
  utools: {
    getNativeId: () => "test",
    db: { get: () => ({ data: { mcpPermissions: permissions } }) },
    registerTool: (name, handler) => (tools[name] = handler),
  },
};
const {
  internal,
  TOOL_GROUPS,
  getPermissions,
} = require("../plugin/lib/quickcommandMcp");
const names = internal.tools.map((t) => t.function.name).sort();
assert.equal(names.length, 18);
assert.deepEqual(Object.keys(tools).sort(), names);
assert.deepEqual(Object.values(TOOL_GROUPS).flat().sort(), names);
assert.deepEqual(getPermissions(), {
  read: true,
  write: true,
  run: true,
  delete: false,
});
const index = require("../plugin/lib/apiIndex.json");
for (const name of [
  "quickcommand.payload",
  "quickcommand.simulateCopy",
  "utools.ubrowser.goto",
  "quickcomposer.data.string.reverse",
  "electron.clipboard.readText",
])
  assert(index[name]?.signatures.length, name);
assert(!index["electron.app.quit"]);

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
    internal.call("qc_validate_command", { command });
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
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
