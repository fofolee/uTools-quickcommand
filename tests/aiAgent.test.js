const assert = require("assert");

global.window = {};
const { parseTextAgentResponse } = require("../plugin/lib/ai.js");
const {
  trimHistory,
  createInitialContext,
  findUniqueText,
} = require("../src/js/ai/editorAgentUtils.js");
const {
  createCommandContext,
  applyCommandConfigPatch,
} = require("../src/js/ai/editorCommandUtils.js");
const {
  migrateOpenAIBaseUrl,
  migrateStoredAIConfigs,
} = require("../src/js/aiConfigUtils.js");

const tests = [];
const test = (name, run) => tests.push({ name, run });

test("解析文本协议操作", () => {
  assert.deepStrictEqual(
    parseTextAgentResponse(
      '<quickcommand-action>{"name":"replace_code","arguments":{"old_text":"a","new_text":"b"}}</quickcommand-action>'
    ),
    {
      type: "action",
      name: "replace_code",
      arguments: { old_text: "a", new_text: "b" },
    }
  );
});

test("解析文本协议最终回复", () => {
  assert.deepStrictEqual(
    parseTextAgentResponse("<quickcommand-final>修改完成</quickcommand-final>"),
    {
      type: "final",
      content: "修改完成",
    }
  );
});

test("无协议标签的普通回复降级为最终文本", () => {
  assert.deepStrictEqual(parseTextAgentResponse("无需修改。"), {
    type: "final",
    content: "无需修改。",
    fallback: true,
  });
});

test("拒绝非法 JSON 和单轮多个操作", () => {
  assert.match(
    parseTextAgentResponse(
      '<quickcommand-action>{"name":bad}</quickcommand-action>'
    ).error,
    /JSON 无效/
  );
  assert.match(
    parseTextAgentResponse(
      '<quickcommand-action>{"name":"read_code","arguments":{}}</quickcommand-action>' +
        '<quickcommand-action>{"name":"get_diagnostics","arguments":{}}</quickcommand-action>'
    ).error,
    /每轮只能返回一个/
  );
  assert.match(
    parseTextAgentResponse(
      '正在读取\n<quickcommand-action>{"name":"read_code","arguments":{}}</quickcommand-action>'
    ).error,
    /标签外不能包含/
  );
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

const createCommand = (overrides = {}) => ({
  program: "quickcommand",
  output: "clip",
  features: {
    explain: "示例命令",
    cmds: ["demo"],
    platform: ["win32", "darwin"],
    mainPush: false,
  },
  ...overrides,
});

test("命令上下文包含匹配、输出、平台和搜索推送", () => {
  assert.deepStrictEqual(createCommandContext(createCommand()), {
    name: "示例命令",
    program: "quickcommand",
    matchRules: ["demo"],
    output: "clip",
    platforms: ["win32", "darwin"],
    mainPush: false,
  });
});

test("命令配置补丁只更新允许的草稿属性", () => {
  const original = createCommand();
  const result = applyCommandConfigPatch(original, {
    match_rules: [{ type: "regex", match: "hello" }],
    output: "notice",
    platforms: ["linux"],
  });
  assert.deepStrictEqual(result.after.matchRules, [
    { type: "regex", match: "/hello/" },
  ]);
  assert.strictEqual(result.after.output, "notice");
  assert.deepStrictEqual(result.after.platforms, ["linux"]);
  assert.strictEqual(original.output, "clip");
  assert.match(result.description, /尚未保存/);
});

test("命令配置拒绝非法输出和空平台", () => {
  assert.throws(
    () => applyCommandConfigPatch(createCommand(), { output: "unknown" }),
    /不支持的输出类型/
  );
  assert.throws(
    () => applyCommandConfigPatch(createCommand(), { platforms: [] }),
    /至少需要保留一个/
  );
});

test("搜索面板推送拒绝窗口等不兼容匹配规则", () => {
  const command = createCommand({
    features: {
      explain: "窗口命令",
      cmds: [{ type: "window", match: { app: ["Finder"] } }],
      platform: ["darwin"],
      mainPush: false,
    },
  });
  assert.throws(
    () => applyCommandConfigPatch(command, { main_push: true }),
    /只支持关键词、正则和所有文本/
  );
});

test("启用搜索面板推送自动切换为纯文本输出", () => {
  const result = applyCommandConfigPatch(createCommand(), {
    main_push: true,
  });
  assert.strictEqual(result.after.mainPush, true);
  assert.strictEqual(result.after.output, "text");
  assert.ok(result.changedFields.includes("输出"));
  assert.ok(result.changedFields.includes("搜索面板推送"));
});

test("旧 OpenAI 接口地址迁移为显式 v1 基础地址", () => {
  assert.strictEqual(
    migrateOpenAIBaseUrl("https://api.openai.com"),
    "https://api.openai.com/v1"
  );
  assert.strictEqual(
    migrateOpenAIBaseUrl("https://api.openai.com/v1/"),
    "https://api.openai.com/v1"
  );
  assert.strictEqual(
    migrateOpenAIBaseUrl("https://api.openai.com/v1/chat/completions"),
    "https://api.openai.com/v1"
  );
});

test("已存 AI 配置只执行一次 v1 迁移", () => {
  const values = {
    cfg_aiConfigs: [
      { apiType: "openai", apiUrl: "https://api.openai.com" },
      { apiType: "ollama", apiUrl: "http://localhost:11434" },
    ],
  };
  const storage = {
    getStorage: (key) => values[key],
    setStorage: (key, value) => {
      values[key] = value;
    },
  };
  assert.strictEqual(migrateStoredAIConfigs(storage), true);
  assert.strictEqual(
    values.cfg_aiConfigs[0].apiUrl,
    "https://api.openai.com/v1"
  );
  assert.strictEqual(
    values.cfg_aiConfigs[1].apiUrl,
    "http://localhost:11434"
  );
  assert.strictEqual(migrateStoredAIConfigs(storage), false);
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
