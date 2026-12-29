const assert = require("assert");

global.window = {};
const {
  parseToolArguments,
  mergeToolCall,
} = require("../plugin/lib/ai/index.js");
const {
  editorTools,
  draftParams,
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

test("askAI 保留旧消息顺序，支持视觉，流式回调后仍返回完整结果", async () => {
  const { chat } = require("../plugin/lib/ai");
  const oldFetch = global.fetch,
    oldUTools = global.utools;
  const image = "data:image/png;base64,YQ==";
  const context = [{ role: "assistant", content: "前文" }];
  const content = { role: "translate", prompt: "输入", context };
  let messages,
    calls = 0;
  try {
    global.utools = {
      allAiModels: async () => [{ id: "vision", vision: true }],
      ai: async (req, onChunk) => {
        calls++;
        messages = req.messages;
        onChunk({ content: "回" });
        onChunk({ content: "答" });
      },
    };
    const options = { showProcessBar: false };
    const config = { apiType: "utools", model: "text" };
    assert.deepEqual(await chat(content, config, options), {
      success: true,
      result: "回答",
    });
    assert.match(messages[0].content, /翻译专家/);
    assert.deepEqual(messages.slice(1), [
      ...context,
      { role: "user", content: "输入" },
    ]);
    const visual = { ...content, system: "保留格式", images: [image] };
    assert.match((await chat(visual, config, options)).error, /视觉/);
    assert.match(
      (await chat({ ...visual, images: ["bad"] }, config, options)).error,
      /PNG/
    );
    assert.equal(calls, 1);
    for (const apiType of ["utools", "openai", "ollama"]) {
      const chunks = [];
      global.fetch = async (_, req) => {
        messages = JSON.parse(req.body).messages;
        return new Response(
          apiType === "openai"
            ? 'data: {"choices":[{"delta":{"content":"回"}}]}\ndata: {"choices":[{"delta":{"content":"答"}}]}\ndata: [DONE]\n'
            : '{"message":{"content":"回"}}\n{"message":{"content":"答"}}\n{"done":true}\n'
        );
      };
      const result = await chat(
        visual,
        { apiType, apiUrl: "https://example.invalid", model: "vision" },
        {
          ...options,
          onStream: (s, end) => chunks.push([s, end]),
        }
      );
      assert.deepEqual(result, { success: true, result: "回答" });
      assert.deepEqual(chunks, [
        ["回", false],
        ["答", false],
        ["", true],
      ]);
      assert.match(messages[0].content, /保留格式$/);
      assert.deepEqual(messages[1], context[0]);
      if (apiType === "ollama") assert.deepEqual(messages[2].images, ["YQ=="]);
      else assert.equal(messages[2].content[1].image_url.url, image);
    }
    global.fetch = async (url, req) => {
      assert.equal(url, "http://localhost:11434/api/chat");
      const body = JSON.parse(req.body);
      assert.match(body.messages[0].content, /翻译专家/);
      return new Response('{"message":{"content":"OK"}}\n');
    };
    const legacy = await chat(
      { presetPrompt: "translate", prompt: "原文" },
      { modelType: "ollama", model: "old", apiUrl: "http://localhost:11434/api/generate" },
      options
    );
    assert.deepEqual(legacy, { success: true, result: "OK" });
  } finally {
    global.fetch = oldFetch;
    global.utools = oldUTools;
  }
});

test("图片按服务格式发送，历史记录只存张数", () => {
  const { userMessage } = require("../plugin/lib/ai/images");
  const { sanitizeConversationMessage } = require("../src/js/aiConversationUtils");
  const url = "data:image/jpeg;base64,YWJj";
  const text = {role:"user",content:"说明"};
  for(const api of ["utools","openai"]) {
    const message=userMessage("说明",[url],api);
    assert.deepEqual(message.content,[{type:"text",text:"说明"},{type:"image_url",image_url:{url}}]);
  }
  assert.deepEqual(userMessage("说明",[url],"ollama"),{...text,images:["YWJj"]});
  assert.deepEqual(userMessage("说明",[],"utools"),text);
  const files = { ...text, fileNames: ["数据.csv"] };
  assert.deepEqual(sanitizeConversationMessage({ ...files, documents: [{ text: "正文" }] }), files);
  assert.throws(()=>userMessage("说明",Array(5).fill(url),"ollama"),/4/);
  assert.deepEqual(sanitizeConversationMessage({...text,images:[url],imageCount:1}),{...text,imageCount:1});
});

test("侧栏提供片段与当前草稿运行工具，复用 MCP 运行参数", () => {
  const tools = Object.entries(require("../plugin/plugin.json").tools).map(
    ([name,spec]) => ({ function: { name, parameters: spec.inputSchema } })
  );
  const available = editorTools(tools);
  assert.deepStrictEqual(available.map(t=>t.function.name).sort(),
    ["qc_api", "qc_get_environment", "run_current_command", "run_snippet"]);
  const run = available.find(t=>t.function.name==="run_current_command");
  assert.deepStrictEqual(Object.keys(run.function.parameters.properties).sort(),["input","timeout","validateOnly"]);
  assert.equal(editorTools(tools,false).length,3);
});

test("执行最新代码和真实配置，忽略模型传入的命令和编号，不改写草稿", () => {
  const draft={program:"quickcommand",cmd:"old",features:{explain:"",platform:["darwin"]}};
  const params=draftParams(draft,"new",{command:{cmd:"other"},code:"saved",validateOnly:true,input:"demo",timeout:100});
  assert.deepStrictEqual(params,{command:{...draft,cmd:"new",features:{...draft.features,explain:"未命名草稿"}},validateOnly:true,input:"demo",timeout:100});
  assert.equal(draft.features.explain,"");
  assert.equal(draft.cmd,"old");
});

test("折叠流式及工具中断的思考段，保留回答和代码示例",()=>{
 const {splitAssistantText}=require("../src/js/ai/assistantText");
 const content="<think>过程</think>回答";
 assert.deepStrictEqual(splitAssistantText(content),{thinking:"过程",answer:"回答"});
 assert.equal(splitAssistantText("<think>未结束").answer,"");
 assert.equal(splitAssistantText("示例 `<think>`").answer,"示例 `<think>`");
 assert.deepStrictEqual(trimHistory([{role:"assistant",content},{role:"assistant",content:"<think>未结束"}]),[{role:"assistant",content:"回答"}]);
});

test("创建记录仅保存命令编号，不持久化完整脚本",()=>{
 const {sanitizeConversationMessage}=require("../src/js/aiConversationUtils");
 const m=sanitizeConversationMessage({role:"tool",toolName:"qc_create_command",status:"success",result:{code:"key_1",command:{cmd:"test"}}});
 assert.equal(m.result.code,"key_1");
 assert.equal(m.result.command,undefined);
});

test("文本和工具调用按时间排列，重复 ID 不覆盖上一轮", () => {
  const { createTimeline } = require("../src/js/aiConversationUtils.js");
  const messages = [];
  for (const n of [1, 2]) {
    const timeline = createTimeline(messages);
    timeline.onStream("先");
    timeline.onStream("运行");
    timeline.onToolStart({ id: "same", name: "qc_run_command" });
    timeline.onToolEnd({ id: "same", success: n === 2, result: { n } });
    timeline.onStream("分析结果");
    timeline.finish();
  }
  assert.deepStrictEqual(messages.map(m => m.content || m.status),
    ["先运行", "error", "分析结果", "先运行", "success", "分析结果"]);
  assert.strictEqual(messages[1].result.n, 1);
});

test("解析对象和 JSON 工具参数", () => {
  assert.deepStrictEqual(parseToolArguments('{"old_text":"a"}'), {
    old_text: "a",
  });
  assert.deepStrictEqual(parseToolArguments({ code: "x" }), { code: "x" });
  assert.throws(() => parseToolArguments("{bad json}"), /有效 JSON/);
});

test("画布仅兼容 JSON 末尾逗号，保留脚本字符串原样", () => {
  const script = 'return [",}", ",]", "quoted\\" ,}"]';
  const raw = `{"changes":[{"script":${JSON.stringify(script)},},],}`;
  assert.deepStrictEqual(parseToolArguments(raw, "edit_canvas"), { changes: [{ script }] });
  assert.throws(() => parseToolArguments(raw, "qc_run_command"), /有效 JSON/);
  for (const invalid of ["null", "[]", "{bad}", '{"changes":[1,,]}'])
    assert.throws(() => parseToolArguments(invalid, "edit_canvas"), /JSON/);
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

test("模型引用跟随设置、失效时回退默认模型、完整地址不拼接", async () => {
  const { chat, chatAgent, getModels } = require("../plugin/lib/ai");
  const original = global.fetch;
  const calls = [];
  const local = { apiType: "openai", id: "default", model: "default", apiUrl: "https://default.invalid/v1" };
  let saved = [local, { ...local, id: "saved", model: "second", apiUrl: "https://gateway.invalid/team/v1", apiToken: "local" }];
  const run = (config) =>
    chat({ prompt: "测试" }, config, { showProcessBar: false }, () => saved);
  global.fetch = async (url, req) => {
    calls.push({
      url,
      auth: req.headers.Authorization,
      model: JSON.parse(req.body).model,
    });
    return new Response(
      'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'
    );
  };
  try {
    await run({ ...local, apiUrl: "https://custom.invalid/service" });
    assert.equal(calls.at(-1).url, "https://custom.invalid/service/chat/completions");
    await run({configId:"unmatched",apiToken:"ignored",apiUrl:"https://ignored.invalid"});
    assert.equal(calls.at(-1).model, "default");
    assert.equal(calls.at(-1).auth, undefined);
    const ref = { configId: "saved" };
    await run({
      ...ref,
      apiUrl: "https://ignored.invalid",
      apiToken: "ignored",
    });
    assert.equal(calls.at(-1).auth, "Bearer local");
    assert.equal(calls.at(-1).url, saved[1].apiUrl + "/chat/completions");
    const exact = "https://gateway.invalid/custom/invoke/?version=3&x=2#";
    assert.equal(migrateOpenAIBaseUrl(exact), exact);
    saved = [{ ...saved[1], apiUrl: exact, model: "new" }];
    for (const config of [ref, {}, saved[0]]) {
      assert.equal((await run(config)).result, "ok");
      assert.equal(calls.at(-1).url, exact.slice(0, -1));
      assert.equal(calls.at(-1).model, "new");
    }
    assert.equal((await chatAgent({ prompt: "测试" }, saved[0])).result, "ok");
    assert.equal(calls.at(-1).url, exact.slice(0, -1));
    const count = calls.length;
    assert.match((await getModels(saved[0])).error, /手动填写/);
    saved = [];
    assert.equal((await run(ref)).success, false);
    assert.equal(calls.length, count);
  } finally {
    global.fetch = original;
  }
});

let failed = 0;
async function runAll() {
  const { chatAgent } = require("../plugin/lib/ai/index.js");
  const makeSseResponse = (delta) => {
    const line = `data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`;
    const encoded = new TextEncoder().encode(line);
    let sent = false;
    return {
      ok: true,
      body: {
        getReader: () => ({
          read: async () => {
            if (sent) return { done: true };
            sent = true;
            return { value: encoded, done: false };
          },
          releaseLock() {},
        }),
      },
    };
  };

  test("达到 maxSteps 时软着陆总结且末轮不传 tools", async () => {
    const origFetch = global.fetch;
    const bodies = [];
    let callIdx = 0;
    global.fetch = async (url, init) => {
      bodies.push(JSON.parse(init.body));
      callIdx += 1;
      if (callIdx <= 2) {
        return makeSseResponse({
          tool_calls: [
            {
              index: 0,
              id: `c${callIdx}`,
              function: { name: "ping", arguments: `{"n":${callIdx}}` },
            },
          ],
        });
      }
      return makeSseResponse({ content: "已完成收尾总结" });
    };
    try {
      const res = await chatAgent(
        {
          prompt: "test",
          tools: [{ type: "function", function: { name: "ping", parameters: {} } }],
        },
        { apiType: "openai", apiUrl: "https://example.com/v1", model: "m" },
        { maxSteps: 2, executeTool: async () => ({ ok: true }) }
      );
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.reachedMaxSteps, true);
      assert.strictEqual(res.result, "已完成收尾总结");
      assert.strictEqual("tools" in bodies.at(-1), false);
    } finally {
      global.fetch = origFetch;
    }
  });

  test("非连续重复调用不中断，连续 3 次相同调用触发熔断", async () => {
    const origFetch = global.fetch;
    const seq = [
      { name: "read", args: "{}" },
      { name: "edit", args: "{}" },
      { name: "read", args: "{}" },
      { name: "edit", args: "{}" },
      { name: "read", args: "{}" },
    ];
    let i = 0;
    global.fetch = async () => {
      if (i < seq.length) {
        const item = seq[i++];
        return makeSseResponse({
          tool_calls: [{ index: 0, id: `id${i}`, function: { name: item.name, arguments: item.args } }],
        });
      }
      return makeSseResponse({ content: "ok" });
    };
    try {
      const okRes = await chatAgent(
        { prompt: "test", tools: [{ type: "function", function: { name: "read", parameters: {} } }] },
        { apiType: "openai", apiUrl: "https://example.com/v1", model: "m" },
        { maxSteps: 10, executeTool: async () => ({ ok: true }) }
      );
      assert.strictEqual(okRes.success, true);
      assert.strictEqual(okRes.result, "ok");

      global.fetch = async () =>
        makeSseResponse({
          tool_calls: [{ index: 0, id: "same", function: { name: "read", arguments: "{}" } }],
        });
      const failRes = await chatAgent(
        { prompt: "test", tools: [{ type: "function", function: { name: "read", parameters: {} } }] },
        { apiType: "openai", apiUrl: "https://example.com/v1", model: "m" },
        { maxSteps: 10, executeTool: async () => ({ ok: true }) }
      );
      assert.strictEqual(failRes.success, false);
      assert.match(failRes.error, /连续重复/);
    } finally {
      global.fetch = origFetch;
    }
  });

  for (const { name, run } of tests) {
    try {
      await run();
      console.log(`✓ ${name}`);
    } catch (error) {
      failed += 1;
      console.error(`✗ ${name}`);
      console.error(error);
    }
  }
  if (failed) process.exit(1);
  console.log(`\n${tests.length} tests passed`);
}
runAll();
