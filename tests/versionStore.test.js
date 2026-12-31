const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createLocalDocStore } = require("../plugin/lib/files/localDocs.js");
const {
  applyDelta,
  checksum,
  createDelta,
  getDiffStats,
  shouldCreateSnapshot,
} = require("../src/js/editorVersionUtils.js");
const {
  sanitizeConversationMessage,
} = require("../src/js/aiConversationUtils.js");

const tests = [];
const test = (name, run) => tests.push({ name, run });

test("增量补丁可还原中文、emoji 和混合换行", () => {
  const oldContent = "第一行\r\nemoji: 😀\nlast";
  const newContent = "第一行\r\nemoji: 🚀\n新增\nlast";
  const delta = createDelta(oldContent, newContent);
  assert.strictEqual(applyDelta(oldContent, delta), newContent);
  assert.strictEqual(checksum(newContent), checksum(newContent));
});

test("损坏的增量补丁会被拒绝", () => {
  const delta = createDelta("before", "after").replace("-before", "-missing");
  assert.throws(() => applyDelta("before", delta), /无法应用/);
});

test("版本统计正确计算增删行", () => {
  assert.deepStrictEqual(getDiffStats("a\nb\n", "a\nc\nd\n"), {
    added: 2,
    removed: 1,
  });
});

test("首版及每十版创建 checkpoint", () => {
  assert.strictEqual(shouldCreateSnapshot([], "", "first"), true);
  const entries = [
    { kind: "snapshot" },
    ...Array.from({ length: 9 }, () => ({ kind: "delta" })),
  ];
  assert.strictEqual(
    shouldCreateSnapshot(entries, "@@ small patch", "small content"),
    true
  );
});

test("AI 编辑工具消息保留 Diff 参数", () => {
  const message = sanitizeConversationMessage({
    role: "tool",
    id: "tool-1",
    toolName: "replace_code",
    status: "success",
    args: { old_text: "a", new_text: "b" },
    result: { success: true, description: "修改代码", code: "不应持久化" },
  });
  assert.deepStrictEqual(message.args, {
    old_text: "a",
    new_text: "b",
  });
  assert.strictEqual(message.persisted, true);
  assert.strictEqual(message.result.code, undefined);
});

test("读取工具不会持久化完整代码结果", () => {
  const message = sanitizeConversationMessage({
    role: "tool",
    toolName: "read_code",
    status: "success",
    args: {},
    result: { success: true, code: "large source" },
  });
  assert.strictEqual(message.args, undefined);
  assert.strictEqual(message.result.code, undefined);
});

test("命令配置工具保留补丁和精简变更摘要", () => {
  const message = sanitizeConversationMessage({
    role: "tool",
    toolName: "update_command_config",
    status: "success",
    args: { platforms: ["darwin"], main_push: true },
    result: {
      success: true,
      description: "已更新平台、搜索面板推送（尚未保存）",
      changedFields: ["平台", "搜索面板推送"],
      before: { platforms: ["win32", "darwin"] },
      after: { platforms: ["darwin"] },
    },
  });
  assert.deepStrictEqual(message.args, {
    platforms: ["darwin"],
    main_push: true,
  });
  assert.deepStrictEqual(message.result.changedFields, [
    "平台",
    "搜索面板推送",
  ]);
  assert.strictEqual(message.result.before, undefined);
  assert.strictEqual(message.result.after, undefined);
});

test("会话清洗会移除 Vue 响应式代理等不可克隆对象", () => {
  const reactiveArgs = new Proxy(
    { match_rules: [{ type: "img" }], platforms: ["darwin"] },
    {}
  );
  const message = sanitizeConversationMessage({
    role: "tool",
    toolName: "update_command_config",
    status: "success",
    args: reactiveArgs,
    result: { success: true },
  });
  assert.deepStrictEqual(message.args, {
    match_rules: [{ type: "img" }],
    platforms: ["darwin"],
  });
  assert.doesNotThrow(() => structuredClone(message));
});

test("localDocs 支持本机目录、中文特殊 ID、前缀过滤与删除", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qc-local-docs-"));
  try {
    const store = createLocalDocStore("versions", {
      getPluginLocalDataPath: () => dir,
    });
    const id = "qcv_中文:key/" + "a".repeat(200);
    assert.strictEqual(store.put({ content: "v1" }, id).ok, true);
    assert.deepStrictEqual(store.get(id), { content: "v1" });
    assert.strictEqual(store.put({ content: "other" }, "qca_1").ok, true);
    assert.strictEqual(store.all("qcv_").length, 1);
    assert.strictEqual(store.all("qca_").length, 1);
    assert.strictEqual(store.del(id).ok, true);
    assert.deepStrictEqual(store.get(id), {});
    assert.strictEqual(store.all("qcv_").length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("localDocs 在无 getPluginLocalDataPath 时回退到 userData 目录", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qc-local-fallback-"));
  try {
    const store = createLocalDocStore("conversations", {
      getPath: (name) => (name === "userData" ? dir : ""),
    });
    assert.strictEqual(store.put({ messages: [1] }, "qca_test").ok, true);
    assert.deepStrictEqual(store.get("qca_test"), { messages: [1] });
    assert.strictEqual(
      fs.existsSync(path.join(dir, "quickcommand", "conversations")),
      true
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

let failed = 0;
tests.forEach(({ name, run }) => {
  try {
    run();
    console.log(`✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`✗ ${name}`);
    console.error(error);
  }
});

if (failed) process.exit(1);
console.log(`\n${tests.length} tests passed`);
