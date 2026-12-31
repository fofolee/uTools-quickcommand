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

test("停止 askAI 同时中止 uTools 和 HTTP 模型的请求", async () => {
  const { chat } = require("../plugin/lib/ai");
  const saved = { fetch: global.fetch, utools: global.utools };
  try {
    for (const apiType of ["utools", "openai"]) {
      let aborted = false;
      function pending() {
        let abort;
        const result = new Promise((_, reject) => {
          abort = () => {
            aborted = true;
            reject(new DOMException("停止", "AbortError"));
          };
        });
        return Object.assign(result, { abort });
      }
      global.utools = { ai: pending };
      global.fetch = (_, { signal }) => {
        const req = pending();
        signal.addEventListener("abort", req.abort);
        return req;
      };
      const controller = new AbortController();
      const request = chat({ prompt: "中止测试" },
        { apiType, apiUrl: "https://example.invalid", model: "test" },
        { signal: controller.signal, showProcessBar: false });
      controller.abort();
      assert.equal(aborted, true);
      assert.equal((await request).success, false);
    }
  } finally {
    Object.assign(global, saved);
  }
});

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
  assert.deepStrictEqual(Object.keys(run.function.parameters.properties).sort(),["input","renderHtml","timeout","validateOnly"]);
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

test("长行定位、续读和原文替换", () => {
  const {readRange} = require("../plugin/lib/ai/readRange");
  const source = "a".repeat(19000)+"needle\nline 2";
  const first = readRange(source);
  assert.equal(first.code.length,8000);
  assert.equal(readRange(source,first.next).column,8001);
  assert.deepStrictEqual(readRange(source,{query:"needle"}).matches,[1]);
  assert(readRange(source,{query:"needle"}).code.includes("needle"));
  assert.throws(()=>readRange(source,{startLine:0}));
});
test("相邻节点查询合批且不跨越编辑",async()=>{
  const {batchNodeReads} = require("../plugin/lib/ai/agentContext");
  const calls = ["a","b",null,"a"].map(op=>({function:{name:op?"query_nodes":"edit_canvas",arguments:{op}}}));
  const inputs=[];
  const pick=batchNodeReads(calls,async(name,args)=>{
    inputs.push(args);
    return args.ops?.map(op=>({op})) || args;
  });
  for (const c of calls)
    assert.deepStrictEqual(await pick(c)(c.function.name,c.function.arguments),c.function.arguments);
  assert.deepStrictEqual(inputs,[{ops:["a","b"]},{op:null},{op:"a"}]);
});

test("按会话缓存查询，截断不污染原始日志", async () => {
  const {trackCalls,toolContent} = require("../plugin/lib/ai/agentContext");
  let calls = 0;
  const execute = trackCalls(async()=>({success:true,n:++calls}));
  await execute("qc_api",{limit:1,query:"test"});
  await execute("qc_api",{query:"test",limit:1});
  assert.equal(calls,1);
  const raw = {output:["x".repeat(90000)],logs:[{level:"log",args:["x"]}],lastNode:{id:"node"}};
  const data = JSON.parse(toolContent("run_canvas",raw));
  assert(data.truncated && data.lastNode.id==="node");
  assert.equal(raw.logs.length,1);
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

  const {
    contextLimit,
    createContextWindow,
    estimate,
  } = require("../plugin/lib/ai/contextWindow");
  const {
    checkpointContext,
    storedHistory,
  } = require("../src/js/aiConversationUtils");
  test("按模型计算窗口，旧配置默认 256K，图片不按 base64 长度计入", () => {
    assert.equal(contextLimit(), 256000);
    assert.equal(contextLimit(""), 256000);
    assert.equal(contextLimit("1000"), 1000000);
    assert.equal(contextLimit(-1), 256000);
    assert(
      estimate({ role: "user", images: ["a".repeat(100000)], content: "ok" }) <
        2000
    );
    assert.equal(
      trimHistory([{ role: "user", content: "a".repeat(30000) }]).length,
      1
    );
  });
  test("摘要按对话持久化，恢复后只发送未覆盖正文，长工具记录不挤掉边界", () => {
    const history = [
      { role: "user", content: "old" },
      { role: "assistant", content: "answer" },
      { role: "user", content: "task" },
    ];
    checkpointContext(history, { users: 1, summary: "memo" });
    history.push(
      ...Array.from({ length: 65 }, () => ({
        role: "tool",
        status: "success",
      })),
      { role: "assistant", content: "result" }
    );
    const saved = storedHistory(history);
    assert.deepEqual(
      trimHistory(saved).map((m) => m.content.split("\n").pop()),
      ["memo", "task", "result"]
    );
    assert.equal(history[0].content, "old");
    assert.deepEqual(trimHistory([]), []);
  });
  test("长对话分段生成摘要，保留系统、最新图片和近轮原文，摘要过程不执行工具", async () => {
    const orig = global.fetch,
      requests = [],
      events = [],
      stream = [];
    const image = "data:image/png;base64,AAAA";
    const api = {
      model: "test",
      apiType: "openai",
      apiUrl: "https://example.test",
      contextK: 16,
    };
    global.fetch = async (_, init) => {
      const body = JSON.parse(init.body);
      requests.push(body);
      if (body.max_tokens) {
        assert(!body.tools);
        assert(body.messages.reduce((n, m) => n + estimate(m), 0) < 16000);
        return makeSseResponse({
          content: "<think>secret</think>memo" + requests.length,
        });
      }
      return makeSseResponse({ content: "done" });
    };
    try {
      const context = [
        { role: "system", content: "rules" },
        { role: "user", content: "旧".repeat(18000) },
        { role: "user", content: "recent" },
        { role: "assistant", content: "okay" },
      ];
      const r = await chatAgent(
        {
          prompt: "now",
          images: [image],
          context,
          tools: [{ type: "function", function: { name: "ping" } }],
        },
        api,
        { onStream: (t) => stream.push(t), onContext: (e) => events.push(e) }
      );
      assert(r.success, r.error);
      assert.equal(requests.length, 3);
      assert(requests[1].messages[1].content.includes("memo1"));
      const messages = requests.at(-1).messages;
      assert.equal(messages[0].content, "rules");
      assert(messages[1].content.endsWith("memo2"));
      assert.equal(messages[2].content, "recent");
      assert.equal(messages.at(-1).content[1].image_url.url, image);
      assert.equal(stream.join(""), "done");
      assert.equal(events.at(-1).users, 2);
      assert.equal(events.at(-1).state, "compressed");
      assert.equal(context[1].content.length, 18000);
    } finally {
      global.fetch = orig;
    }
  });
  test("服务端超限只重试一次，已执行的工具不会重放", async () => {
    const orig = global.fetch;
    let executed = 0,
      requests = 0;
    global.fetch = async (_, init) => {
      const body = JSON.parse(init.body);
      requests++;
      if (requests === 1)
        return makeSseResponse({
          tool_calls: [
            { index: 0, id: "a", function: { name: "read", arguments: "{}" } },
          ],
        });
      if (requests === 2)
        return {
          ok: false,
          status: 400,
          json: async () => ({ error: { code: "context_length_exceeded" } }),
        };
      if (body.max_tokens) return makeSseResponse({ content: "已读" });
      assert(!body.messages.some((m) => m.role === "tool" || m.tool_calls));
      return makeSseResponse({ content: "done" });
    };
    try {
      const r = await chatAgent(
        { prompt: "now" },
        { model: "test", apiType: "openai", apiUrl: "https://example.test" },
        {
          executeTool: async () => {
            executed++;
            return "abc".repeat(400);
          },
        }
      );
      assert(r.success, r.error);
      assert.equal(requests, 4);
      assert.equal(executed, 1);
    } finally {
      global.fetch = orig;
    }
  });
  test("按实际 usage 触发压缩，保留最近完整工具组，摘要失败不修改原请求", async () => {
    const messages = [
      { role: "user", content: "abc".repeat(1000) },
      { role: "user", content: "now" },
    ];
    const events = [];
    let result = "";
    const ctx = createContextWindow(
      messages,
      { contextK: 8 },
      async () => ({ content: result }),
      (e) => events.push(e)
    );
    await ctx.prepare([]);
    ctx.record(6550);
    messages.push(
      { role: "assistant", tool_calls: [{ id: "1" }] },
      { role: "tool", tool_call_id: "1", content: "ok" }
    );
    await assert.rejects(ctx.prepare([]), /压缩失败/);
    assert.equal(events.at(-1).state, "failed");
    assert.equal(messages.length, 4);
    result = "memo";
    ctx.record(7000);
    await ctx.prepare([]);
    assert.equal(
      messages.at(-2).tool_calls[0].id,
      messages.at(-1).tool_call_id
    );
    assert(messages[0].content.includes("memo"));
  });
  test("压缩可停止，当前输入自身超限不发送请求", async () => {
    let controller,
      count = 0;
    const orig = global.fetch;
    global.fetch = async (_, init) => {
      count++;
      controller.abort();
      assert(init.signal.aborted);
      throw Object.assign(Error("abort"), { name: "AbortError" });
    };
    try {
      const api = {
        model: "test",
        apiType: "openai",
        apiUrl: "https://example.test",
        contextK: 8,
      };
      const big = "大".repeat(6000);
      const r = await chatAgent(
        { prompt: "now", context: [{ role: "user", content: big }] },
        api,
        { onFetch: (c) => (controller = c) }
      );
      assert(r.cancelled);
      const fail = await chatAgent({ prompt: big }, api);
      assert.match(fail.error, /缩短输入/);
      assert.equal(count, 1);
    } finally {
      global.fetch = orig;
    }
  });
  test("缓存的工具输出可检索和分页，跨请求隔离且限制内存", () => {
    const { artifacts } = require("../plugin/lib/ai/agentRuntime");
    const a = artifacts();
    const { id } = a.store(
      "read",
      "x".repeat(15000) + "关键字" + "y".repeat(4000)
    );
    assert(a.read({ id, query: "关键字" }).text.includes("关键字"));
    assert.equal(a.read({ id, length: 5000 }).next, 5000);
    assert.equal(a.read({}).files.length, 1);
    assert.throws(() => artifacts().read({ id }));
    for (let i = 0; i < 16; i++) a.store("read", "foo");
    assert.throws(() => a.read({ id }));
  });
  test("三个入口使用同一计划、工具结果及统计逻辑，按步骤回查验收", async () => {
    const orig = global.fetch;
    const api = {
      model: "test",
      apiType: "openai",
      apiUrl: "https://example.test",
    };
    try {
      for (const scope of ["management", "editor", "canvas"]) {
        let snapshot,
          call = 0;
        const requests = [];
        const invoke = (name, args) =>
          makeSseResponse({
            tool_calls: [
              {
                index: 0,
                id: "tool-" + call,
                function: { name, arguments: JSON.stringify(args) },
              },
            ],
          });
        global.fetch = async (_, init) => {
          requests.push(JSON.parse(init.body));
          call++;
          if (call === 1)
            return invoke("update_plan", {
              steps: [{ title: "读取结果", status: "active" }],
            });
          if (call === 2) return invoke("inspect", {});
          if (call === 3)
            return invoke("read_artifact", { id: "a1", query: "关键字" });
          if (call === 4) return makeSseResponse({ content: "已查询" });
          if (call === 5)
            return invoke("update_plan", {
              steps: [{ title: "读取结果", status: "done" }],
            });
          return makeSseResponse({ content: "已核对" });
        };
        const r = await chatAgent(
          {
            prompt: "test",
            tools: [{ type: "function", function: { name: "inspect" } }],
          },
          api,
          {
            scope,
            runtime: true,
            onTask: (t) => (snapshot = t),
            executeTool: async () => ({
              data: "x".repeat(7000) + "关键字" + "y".repeat(7000),
            }),
          }
        );
        assert(r.success, r.error);
        assert(
          requests[1].messages.some((m) => m.content?.includes("读取结果"))
        );
        assert(!requests[2].messages.at(-1).content.includes("关键字"));
        assert(requests[3].messages.at(-1).content.includes("关键字"));
        assert(requests[4].messages.at(-1).content.includes("自动验收"));
        assert.equal(snapshot.plan[0].status, "done");
        assert.equal(snapshot.stats.requests, 6);
        assert.equal(snapshot.stats.tools, 4);
        assert(!JSON.stringify(snapshot).includes("关键字"));
      }
    } finally {
      global.fetch = orig;
    }
  });
  test("片段与写入同轮时，三个入口都等结果返回再决定下一步", async () => {
    const orig = global.fetch;
    const { runGuide } = require("../src/js/ai/agentRun");
    assert.match(runGuide, /run_snippet/);
    assert.match(runGuide, /AppleScript.*UIA/);
    assert.match(runGuide, /uBrowser.*CDP/);
    try {
      for (const [scope, edit] of [
        ["canvas", "edit_canvas"],
        ["editor", "write_code"],
        ["management", "qc_run_command"],
      ]) {
        const executed = [];
        let round = 0;
        const call = (index, name, args) => ({
          index, id: "id-" + round + "-" + index,
          function: { name, arguments: JSON.stringify(args) },
        });
        global.fetch = async (_, init) => {
          round++;
          if (round === 1) return makeSseResponse({ tool_calls: [
            call(0, edit, { guessed: true }),
            call(1, "run_snippet", { reason: "检查应用" }),
            call(2, "qc_create_command", {}),
          ] });
          if (round === 2) {
            const messages = JSON.parse(init.body).messages.slice(-3);
            assert.deepEqual(messages.map(m => m.tool_call_id), ["id-1-0", "id-1-1", "id-1-2"]);
            assert(JSON.parse(messages[0].content).deferred);
            assert.match(messages[1].content, /EdgeRunning/);
            assert(JSON.parse(messages[2].content).deferred);
            assert.deepEqual(executed, ["run_snippet"]);
            return makeSseResponse({ tool_calls: [
              call(0, edit, { validateOnly: true }),
            ] });
          }
          return makeSseResponse({ content: "完成" });
        };
        const result = await chatAgent({
          prompt: "为已打开的 Edge 编写查询",
          tools: [edit, "run_snippet", "qc_create_command"].map(name => ({
            type: "function", function: { name },
          })),
        }, { apiType: "openai", apiUrl: "https://example.test", model: "test" }, {
          runtime: true, scope,
          executeTool: async (name, args) => {
            executed.push(name);
            assert(!args.guessed);
            return { ok: true, output: [{ EdgeRunning: true }] };
          },
        });
        assert(result.success, result.error);
        assert.deepEqual(executed, ["run_snippet", edit]);
      }
    } finally {
      global.fetch = orig;
    }
  });
  test("用户禁止保存或执行时，即使模型仍然调用也无法写入或运行", async () => {
    const { createRuntime } = require("../plugin/lib/ai/agentRuntime");
    let calls = 0;
    const names = [
      "qc_create_command",
      "qc_run_command",
      "qc_create_flow_command",
      "run_snippet",
      "run_canvas",
    ];
    const ctx = createRuntime(
      {
        taskPrompt: "只要草稿，不要保存，不用再运行。",
        executeTool: () => {
          calls++;
          return { ok: true };
        },
      },
      names.map((name) => ({ function: { name } })),
      []
    );
    assert(!ctx.visible().some((t) => t.function.name.startsWith("qc_create")));
    for (const name of names)
      await assert.rejects(ctx.dispatch(name, {}), /用户禁止/);
    assert.equal(calls, 0);
    await ctx.dispatch("run_canvas", { validateOnly: true });
    assert.equal(calls, 1);
  });
  test("自动验收校验最新编辑器草稿，失败的校验不会触发保存", async () => {
    const { createRuntime } = require("../plugin/lib/ai/agentRuntime");
    const called = [];
    let latest;
    const rt = createRuntime(
      {
        taskPrompt: "请实际跑一下",
        onTask: (t) => (latest = t),
        executeTool: async (n) => {
          called.push(n);
          return { ok: false, error: "语法错误" };
        },
      },
      [
        "qc_create_command",
        "write_code",
        "get_diagnostics",
        "run_current_command",
      ].map((name) => ({ function: { name } })),
      []
    );
    const res = await rt.dispatch("qc_create_command", {
      command: { program: "quickcommand", cmd: "(" },
    });
    assert.equal(res.success, false);
    assert.deepEqual(called, ["qc_run_command"]);
    await rt.dispatch("write_code", {});
    rt.observe({ name: "write_code", args: {}, result: {}, success: true });
    assert(rt.diagnostics());
    assert.equal(latest.plan.length, 2);
    rt.observe({
      name: "run_current_command",
      args: {},
      result: {},
      success: true,
    });
    assert(!rt.diagnostics());
    assert(latest.plan.every((s) => s.status === "done"));
    rt.observe({ name: "write_code", args: {}, result: {}, success: true });
    assert(!latest.checks.execution);
    assert(rt.review());
    assert(!rt.review());
  });
  test("短追问不重复压缩，超出安全余量后仍可生成新摘要", async () => {
    const { memoryMessage } = require("../plugin/lib/ai/contextWindow");
    const history = [
      { role: "system", content: "a".repeat(18000) },
      memoryMessage("b".repeat(1050)),
      { role: "user", content: "短追问" },
      { role: "user", content: "现在" },
    ];
    let count = 0;
    const ctx = createContextWindow(history, { contextK: 8 }, async () => {
      count++;
      return { content: "短摘要" };
    });
    await ctx.prepare([]);
    assert.equal(count, 0);
    history.push(
      { role: "assistant", tool_calls: [{ id: "call" }] },
      { role: "tool", tool_call_id: "call", content: "c".repeat(2700) }
    );
    await ctx.prepare([]);
    assert.equal(count, 1);
  });
  test("限流按 Retry-After 重试一次，用量兼容回退不多计，额度不足不重试", async () => {
    const before = global.fetch;
    const api = {
      model: "test",
      apiType: "openai",
      apiUrl: "https://example.test",
    };
    let snapshot;
    const ask = () =>
      chatAgent({ prompt: "hello" }, api, {
        runtime: true,
        onTask: (t) => (snapshot = t),
      });
    let requests = 0;
    try {
      global.fetch = async (_, init) => {
        requests++;
        if (requests === 1)
          return {
            ok: false,
            status: 429,
            headers: { get: () => "0.001" },
            json: async () => ({ error: "rate limit" }),
          };
        if (requests === 2)
          return {
            ok: false,
            status: 400,
            json: async () => ({ error: "unknown stream_options" }),
          };
        assert(!JSON.parse(init.body).stream_options);
        return new Response(
          'data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":345,"completion_tokens":11,"prompt_tokens_details":{"cached_tokens":100}}}\n\ndata: [DONE]\n\n'
        );
      };
      assert((await ask()).success);
      assert.equal(snapshot.stats.retries, 2);
      assert.equal(snapshot.stats.requests, 3);
      assert.equal(snapshot.stats.reported, 1);
      assert.equal(snapshot.stats.cached, 100);
      assert.equal(snapshot.stats.input, 345);
      global.fetch = async () => ({
        ok: false,
        status: 429,
        json: async () => ({ error: { code: "AccountQuotaExceeded" } }),
      });
      assert.match((await ask()).error, /额度/);
      assert.equal(snapshot.stats.requests, 1);
    } finally {
      global.fetch = before;
    }
  });
  test("获得拒绝后不能通过切换执行工具重试，静态校验仍可用", async () => {
    const { createRuntime } = require("../plugin/lib/ai/agentRuntime");
    const rt = createRuntime(
      { executeTool: () => ({ ok: true }) },
      ["run_canvas", "run_snippet", "qc_run_command"].map((name) => ({
        function: { name },
      })),
      []
    );
    rt.observe({
      name: "run_canvas",
      args: {},
      result: { error: "未获准执行" },
      success: false,
    });
    await assert.rejects(rt.dispatch("run_snippet", {}), /未获准/);
    await assert.rejects(rt.dispatch("qc_run_command", {}), /未获准/);
    assert((await rt.dispatch("run_canvas", { validateOnly: true })).ok);
    assert(!rt.review());
  });
  test("任务计划允许常见状态名，错误时不覆盖有效计划", async () => {
    const { createRuntime } = require("../plugin/lib/ai/agentRuntime");
    let latest;
    const rt = createRuntime(
      { onTask: (t) => (latest = t) },
      [],
      [{ role: "user", content: "测试" }]
    );
    const steps = ["completed", "in_progress", "pending", "blocked"].map(
      (status, i) => ({ title: "任务" + i, status })
    );
    await rt.dispatch("update_plan", { steps });
    rt.emit();
    const before = latest.plan;
    assert.deepEqual(
      before.map((s) => s.status),
      ["done", "active", "pending", "blocked"]
    );
    await assert.rejects(
      rt.dispatch("update_plan", {
        steps: [...steps, { title: "重复", status: "active" }],
      }),
      /steps\[4\]/
    );
    await assert.rejects(
      rt.dispatch("update_plan", { steps: [{ title: "未知", status: "bad" }] }),
      /steps\[0\].status/
    );
    rt.emit();
    assert.deepEqual(latest.plan, before);
  });
  test("任务耗时支持时分秒和明细毫秒，跨天不回绕", () => {
    const { formatTaskDuration } = require("../src/js/aiConversationUtils");
    assert.equal(formatTaskDuration(338024), "00:05:38");
    assert.equal(formatTaskDuration(3662019, true), "01:01:02.019");
    assert.equal(formatTaskDuration(6, true), "00:00:00.006");
    assert.equal(formatTaskDuration(90000000), "25:00:00");
  });
  test("脚本草稿分段读取，失败的替换保留原稿，仅在对应命令创建成功时清理", () => {
    const { scriptSession } = require("../src/js/ai/scriptDraft");
    let snapshot;
    const storage = {
      readScript: () => snapshot,
      saveScript: (c) => (snapshot = c),
    };
    const create = () => scriptSession([], storage, [], false);
    const a = create();
    const command = {
      program: "html",
      cmd: "x".repeat(10000) + "宠物",
      features: { explain: "宠物" },
    };
    a.record("qc_run_command", { command, input: "secret" }, { ok: true });
    assert(!snapshot.input);
    const b = create();
    assert(b.read({ query: "宠物" }).code.includes("宠物"));
    assert.throws(() =>
      b.resolve("qc_run_command", { useDraft: true, code: "other" })
    );
    const patch = b.resolve("qc_run_command", {
      useDraft: true,
      oldText: "宠物",
      newText: "测试",
      validateOnly: true,
    });
    b.record("qc_run_command", patch, { ok: false });
    assert.deepEqual(snapshot, command);
    b.record(
      "qc_create_command",
      { command: { ...command, cmd: "other" } },
      { ok: true }
    );
    assert.deepEqual(snapshot, command);
    const saved = b.resolve("qc_create_command", {
      useDraft: true,
      icon: { type: "default" },
    });
    assert.deepEqual(saved.command, command);
    b.record("qc_create_command", saved, { ok: true });
    assert.equal(snapshot, null);
    assert(!create().pending);
  });
  test("长任务保留工具配对和指南，提前提醒收尾，连续失败停止", async () => {
    const before = global.fetch;
    const requests = [];
    let notice = "";
    const api = {
      apiType: "openai",
      apiUrl: "https://example.com/v1",
      model: "test",
    };
    global.fetch = async (_, init) => {
      requests.push(JSON.parse(init.body));
      const i = requests.length;
      if (i === 10) return makeSseResponse({ content: "done" });
      return makeSseResponse({
        tool_calls: [
          {
            index: 0,
            id: "id" + i,
            function: { name: "read_canvas", arguments: JSON.stringify({ i }) },
          },
        ],
      });
    };
    try {
      const result = await chatAgent({ prompt: "test" }, api, {
        maxSteps: 10,
        onProgress: (m) => (notice = m),
        executeTool: async (_, a) =>
          a.i === 1 ? { guide: "guide content" } : { n: a.i },
      });
      assert(result.success && notice);
      const messages = requests.at(-1).messages;
      assert.equal(messages.filter((m) => m.role === "tool").length, 9);
      assert(messages.some((m) => m.content?.includes("guide content")));
      messages.forEach((m, i) => {
        if (m.role === "tool")
          assert.equal(messages[i - 1].tool_calls[0].id, m.tool_call_id);
      });
      requests.length = 0;
      const failure = await chatAgent({ prompt: "test" }, api, {
        executeTool: async () => {
          throw Error("no progress");
        },
      });
      assert.match(failure.error, /连续 5 次/);
      assert.equal(requests.length, 5);
    } finally {
      global.fetch = before;
    }
  });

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

  test("WebProxy 传递流式内容、工具结果、重试信息和取消信号", async () => {
    const { hostAgentRound } = await import("../scripts/web/adapter/native.js");
    const agentStream = require("../plugin/lib/webBridge/agentStream");
    const round = (send) => hostAgentRound({
      agentRound: (...args) => agentStream(send, new AbortController(), ...args).reader,
    });
    const abort = new AbortController();
    let text = "";
    const args = [[], [], {}, abort.signal, chunk => { text += chunk; }];
    const result = await round(async (_, tools, config, signal, push) => {
      push("一");
      await new Promise(resolve => setImmediate(resolve));
      push("二");
      return { toolCalls: [{ id: "test" }] };
    })(...args);
    assert.strictEqual(text, "一二");
    assert.strictEqual(result.toolCalls[0].id, "test");
    await assert.rejects(round(async () => {
      throw Object.assign(Error("limit"), { retryMs: 500 });
    })(...args), { message: "limit", retryMs: 500 });
    let stopped = false;
    const pending = round((_, tools, config, signal) => new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => {
        stopped = true;
        reject(signal.reason);
      });
    }))(...args);
    abort.abort();
    await assert.rejects(pending, { name: "AbortError" });
    assert(stopped);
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
