const assert = require("assert");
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
