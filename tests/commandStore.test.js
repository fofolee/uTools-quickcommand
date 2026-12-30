/**
 * commandStore 的自检脚本（不依赖 uTools，用假 db 跑一遍增删改查）
 * 运行：node tests/commandStore.test.js
 */
const assert = require("assert");

const db = new Map();
const features = new Map();

global.window = {
  lodashM: { cloneDeep: (x) => JSON.parse(JSON.stringify(x)) },
  dispatchEvent: () => true,
  utools: {
    db: {
      get: (id) => (db.has(id) ? { _id: id, _rev: "1-x", data: db.get(id) } : undefined),
      put: (doc) => (db.set(doc._id, doc.data), { ok: true }),
      remove: (id) => (db.delete(id), { ok: true }),
      allDocs: (prefix) =>
        [...db.entries()]
          .filter(([id]) => id.startsWith(prefix))
          .map(([id, data]) => ({ _id: id, data })),
    },
    getFeatures: () => [...features.values()],
    setFeature: (feature) => (features.set(feature.code, feature), true),
    removeFeature: (code) => features.delete(code),
  },
};
global.localStorage = { length: 0, key: () => null, removeItem: () => {} };

const store = require("../plugin/lib/command/store.js");

const draft = {
  program: "quickcommand",
  cmd: "console.log(1)",
  features: { explain: "测试命令", cmds: ["测试命令"] },
  output: "text",
  tags: ["测试"],
};

// 建
const created = store.create(draft);
assert.deepStrictEqual(created.errors, undefined);
const command = created.command;
const code = command.features.code;
assert.match(code, /^key_[0-9a-f]{8}$/);
assert.strictEqual(command.features.cmds[0], "测试命令");
assert.strictEqual(command.features.mainHide, false);
const platforms = ["win32", "linux", "darwin"];
assert.deepStrictEqual(command.features.platform, platforms);
assert.deepStrictEqual(store.get(code).features.platform, platforms);
assert.deepStrictEqual(features.get(code).platform, platforms);
assert.strictEqual(draft.features.platform, undefined);
assert.ok(store.create({ ...draft, features: { ...draft.features, platform: [] } }).errors.length);
// 不带图标时用该执行方式的默认图标
assert.strictEqual(command.features.icon, "logo/quickcommand.png");
const pyCommand = store.create({
  program: "python",
  cmd: "print(1)",
  features: { explain: "py", cmds: ["py"], platform: ["darwin"] },
}).command;
assert.strictEqual(pyCommand.features.icon, "logo/python.png");
const pyCode = pyCommand.features.code;
assert.deepStrictEqual(features.get(pyCode).platform, ["darwin"]);
store.update(pyCode, { ...pyCommand, features: { explain: "py", cmds: ["py"] } });
assert.deepStrictEqual(features.get(pyCode).platform, ["darwin"]);
delete db.get("qc_" + pyCode).features.platform;
assert.deepStrictEqual(store.update(pyCode, draft).command.features.platform, platforms);
const customCommand = store.create({
  program: "custom",
  cmd: "x",
  features: { explain: "自定义", cmds: ["自定义"], icon: "data:image/png;base64,xxx" },
}).command;
assert.strictEqual(customCommand.features.icon, "data:image/png;base64,xxx");
store.remove(pyCommand.features.code);
store.remove(customCommand.features.code);
assert.ok(db.has("qc_" + code));
assert.ok(features.has(code));

// 参数不合法时不落库
const before = db.size;
assert.ok(store.create({ ...draft, program: "python3" }).errors.length);
assert.ok(store.create({ ...draft, features: { explain: "", cmds: [] } }).errors.length);
assert.strictEqual(db.size, before);

// 查
assert.strictEqual(store.list({}).total, 1);
assert.strictEqual(store.list({ tag: "测试" }).total, 1);
assert.strictEqual(store.list({ tag: "不存在" }).total, 0);
assert.strictEqual(store.list({ keyword: "测试" }).total, 1);
assert.strictEqual(store.list({ enabled: true }).total, 1);
assert.strictEqual(store.list({ enabled: false }).total, 0);
assert.deepStrictEqual(store.listTags(), [{ tag: "测试", count: 1 }]);
assert.strictEqual(store.get(code).cmd, "console.log(1)");

// 改
const updated = store.update(code, {
  ...command,
  cmd: "console.log(2)",
  features: { ...command.features, explain: "改名了" },
});
assert.strictEqual(updated.command.features.code, code);
assert.strictEqual(updated.command.features.explain, "改名了");
assert.strictEqual(db.get("qc_" + code).cmd, "console.log(2)");
// 字符串形式的触发方式是关键词，不派生 label；对象形式的匹配规则 label 跟随 explain
assert.strictEqual(db.get("qc_" + code).features.cmds[0], "测试命令");
const withRule = store.create({
  ...draft,
  features: { explain: "正则命令", cmds: [{ type: "regex", match: "/^\\d+$/i" }] },
}).command;
assert.strictEqual(withRule.features.cmds[0].label, "正则命令");
assert.ok(store.update(code, { ...command, tags: "不是数组" }).errors.length);
assert.ok(store.update(code, { ...command, features: { ...command.features, icon: "x".repeat(40000) } }).errors.length);

// 启用/禁用
assert.deepStrictEqual(store.setEnabled([code], false), [{ code, enabled: false }]);
assert.ok(!features.has(code));
assert.strictEqual(store.list({ enabled: false }).total, 1);
store.setEnabled([code], true);
assert.ok(features.has(code));

// 内置命令一律只读
assert.throws(() => store.get("default_textReplacer"), /内置/);
assert.throws(() => store.remove("default_textReplacer"), /内置/);
assert.throws(() => store.update("default_textReplacer", draft), /内置/);
assert.notDeepStrictEqual(store.create({ ...draft, features: { ...draft.features, code: "default_x" } }).command.features.code, "default_x");

// 删
const removed = store.remove(code);
assert.strictEqual(removed.features.code, code);
assert.ok(!db.has("qc_" + code));
assert.ok(!features.has(code));
assert.throws(() => store.get(code), /没有找到/);

console.log("commandStore 自检通过");

// 沿用上面的内存数据库，验证合并后的工具分流，不修改真实插件权限。
async function testMergedTools() {
  window.utools.getNativeId = () => "test";
  db.set("cfg_test_profile", { mcpPermissions: { delete: true } });
  const external = {};
  window.utools.registerTool = (name, handler) => (external[name] = handler);
  const { internal: { call } } = require("../plugin/lib/mcp");
  const history = [];
  window.qcBridge = {
    history: {
      appendVersion(_, entry) {
        if (history[0]?.content !== entry.content)
          history.unshift({ ...entry, id: String(history.length) });
      },
      listVersions: () => history,
      getVersionContent: (_, id) => history.find(v => v.id === id).content,
    },
    removeHistory() {},
    runCommand: command => ({ output: [command.cmd] }),
  };
  const use = async (name, args) => {
    const result = await call("qc_" + name, args, () => true);
    assert.strictEqual(result.ok, true, result.error);
    return result;
  };
  const command = { ...draft, tags: ["合并验收"] };
  const size = db.size;
  await use("run_command", { command });
  assert.strictEqual(db.size, size);
  const { code } = await use("create_command", { command });
  const second = await use("create_command", { command });
  const list = await use("list_commands", { keyword: "不存在" });
  assert.strictEqual(list.total, 0);
  assert(list.tags.some(t => t.tag === "合并验收" && t.count === 2));
  await use("update_command", { codes: [code, second.code], enabled: false });
  assert(!features.has(code) && !features.has(second.code));
  await use("update_command", { code, enabled: true });
  assert(features.has(code));
  await use("update_command", { code, oldText: "1", newText: "2" });
  assert.deepStrictEqual((await use("run_command", { code })).output, ["console.log(2)"]);
  await use("update_command", { code, patch: { features: { explain: "修改后" } } });
  const { versions } = await use("get_versions", { code });
  const versionId = versions[1].id;
  assert.strictEqual((await use("get_versions", { code, versionId })).cmd, draft.cmd);
  await use("restore_version", { code, versionId });
  assert.strictEqual(store.get(code).cmd, draft.cmd);
  assert.strictEqual(store.get(code).features.explain, "修改后");
  await use("update_command", { code, command });
  await use("delete_command", { code });
  await use("delete_command", { code: second.code });
  assert.strictEqual(db.size, size);
  console.log("MCP 合并工具分流通过");

  const png = "data:image/png;base64,AAAA";
  let calls = 0, complete, search;
  window.qcBridge.icons = {
    auto: () => true,
    normalize: async value => {
      assert.equal(value, "/tmp/logo.png");
      return png;
    },
    generate: (name, keywords) => new Promise(resolve => {
      calls++;
      search = { name, keywords };
      complete = resolve;
    }),
  };
  const imported = await use("create_command", {
    command, icon: {type: "file", value: "/tmp/logo.png"},
  });
  assert.equal(store.get(imported.code).features.icon, png);
  assert(!JSON.stringify(store.get(imported.code)).includes("/tmp/"));
  await use("update_command", {code: imported.code, command});
  assert.equal(store.get(imported.code).features.icon, png);
  assert.equal(calls, 0);
  const generated = await use("create_command", {command});
  assert.equal(generated.iconStatus, "generating");
  assert.deepStrictEqual(search, { name: command.features.explain, keywords: undefined });
  assert.equal((await use("get_command", {code:generated.code})).iconStatus, "generating");
  complete(png);
  await new Promise(setImmediate);
  assert.equal(store.get(generated.code).features.icon, png);
  assert.equal((await use("get_command", {code:generated.code})).iconStatus, undefined);
  const icon = { type: "icons8", keywords: ["color picker", "eyedropper"] };
  const matched = await external.qc_create_command({ command, icon });
  assert.equal(matched.iconStatus, "generating");
  assert.deepStrictEqual(search.keywords, icon.keywords);
  complete(png);
  await new Promise(setImmediate);
  assert.equal(store.get(matched.code).features.icon, png);
  assert(!JSON.stringify(store.get(matched.code)).includes("eyedropper"));
  const custom = await use("create_command", {
    command: { ...command, features: { ...command.features, icon: "/tmp/logo.png" } },
    icon,
  });
  assert.equal(store.get(custom.code).features.icon, png);
  await use("create_command", { command, icon: { type: "default" } });
  window.qcBridge.icons.auto = () => false;
  await use("create_command", { command, icon });
  assert.equal(calls, 2);
  await use("update_command", { code: imported.code, icon });
  assert.equal(calls, 3);
  assert.deepStrictEqual(search.keywords, icon.keywords);
  db.set("cfg_test_profile", {mcpPermissions:{write:false}});
  complete(png + "changed");
  await new Promise(setImmediate);
  assert.equal(store.get(imported.code).features.icon, png);
  db.set("cfg_test_profile", {mcpPermissions:{write:true}});
  const {scheduleIcon} = require("../plugin/lib/mcp/icon");
  scheduleIcon({icon:{type:"ai"}}, {...imported,revision:"outdated"}, false, store, ()=>true);
  complete(png + "changed");
  await new Promise(setImmediate);
  assert.equal(store.get(imported.code).features.icon, png);
  console.log("MCP 自带图标、后台生成、权限撤销和版本冲突检查通过");
}
testMergedTools().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

async function testDeletionQueue() {
  const { deletionQueue } = await import("../src/js/commandDeletion.js");
  const batches = [];
  let release;
  const enqueue = deletionQueue(async (entries) => {
    batches.push([...entries]);
    if (batches.length === 1) await new Promise((resolve) => { release = resolve; });
    if (entries.has("failed")) throw Error("failed");
  });
  const first = enqueue("a", 1);
  assert.equal(first, enqueue("a", 1));
  assert.equal(first, enqueue("b", 2));
  await new Promise(setImmediate);
  const second = enqueue("c", 3);
  await new Promise(setImmediate);
  assert.deepStrictEqual(batches, [[["a", 1], ["b", 2]]]);
  release();
  await second;
  assert.deepStrictEqual(batches[1], [["c", 3]]);
  await assert.rejects(enqueue("failed", 4), /failed/);
  await enqueue("d", 5);
  assert.deepStrictEqual(batches[3], [["d", 5]]);
  console.log("批量删除合并、去重、串行与异常恢复通过");
}
testDeletionQueue().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
