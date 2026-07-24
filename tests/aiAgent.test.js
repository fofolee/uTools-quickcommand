const assert = require("assert");

global.window = {};
const {
  parseToolArguments,
  mergeToolCall,
} = require("../plugin/lib/ai.js");
const {
  trimHistory,
  createInitialContext,
  findUniqueText,
} = require("../src/js/ai/editorAgentUtils.js");

const tests = [];
const test = (name, run) => tests.push({ name, run });

test("解析对象和 JSON 工具参数", () => {
  assert.deepStrictEqual(parseToolArguments('{"old_text":"a"}'), {
    old_text: "a",
  });
  assert.deepStrictEqual(parseToolArguments({ code: "x" }), { code: "x" });
  assert.throws(() => parseToolArguments("{bad json}"), /有效 JSON/);
});

test("合并 OpenAI 流式工具调用片段", () => {
  const calls = [];
  mergeToolCall(
    calls,
    {
      index: 0,
      id: "call_1",
      function: { name: "replace_", arguments: '{"old_' },
    },
    0
  );
  mergeToolCall(
    calls,
    {
      index: 0,
      function: { name: "code", arguments: 'text":"a"}' },
    },
    0
  );
  assert.strictEqual(calls[0].function.name, "replace_code");
  assert.deepStrictEqual(parseToolArguments(calls[0].function.arguments), {
    old_text: "a",
  });
});

test("上下文裁剪保留最近的完整消息", () => {
  const history = [
    { role: "user", content: "12345" },
    { role: "assistant", content: "67890" },
    { role: "tool", content: "ignored" },
    { role: "user", content: "abc" },
  ];
  assert.deepStrictEqual(trimHistory(history, 8), [
    { role: "assistant", content: "67890" },
    { role: "user", content: "abc" },
  ]);
});

test("大代码上下文会截断但保留首尾", () => {
  const context = createInitialContext({ code: "0123456789" }, 6);
  assert.strictEqual(context.codeTruncated, true);
  assert.ok(context.code.startsWith("012"));
  assert.ok(context.code.endsWith("789"));
});

test("精确替换只接受唯一旧文本", () => {
  assert.strictEqual(findUniqueText("before target after", "target"), 7);
  assert.throws(() => findUniqueText("same same", "same"), /出现多次/);
  assert.throws(() => findUniqueText("abc", "missing"), /未找到/);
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
