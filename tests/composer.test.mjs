import assert from "node:assert/strict";
import { importScript as parseCode } from "../src/js/composer/core/importScript.js";
import { compile as generateFlowsCode } from "../src/js/composer/core/compile.js";
import { otherCommands } from "../src/js/composer/commands/otherCommands.js";
import { notifyCommands } from "../src/js/composer/commands/notifyCommands.js";
import lodash from "lodash";
globalThis.window = { lodashM: lodash };
const find = (value) =>
  [...otherCommands.commands, ...notifyCommands.commands].find(
    (c) => c.value === value
  );
const parse = (s) => parseCode(s, find);
const flows = parse(
  'if(a){await quickcommand.asyncSleep(100)}else{console.log("a")} unknown(1)'
);
const cmds = flows[0].nodes;
assert.deepEqual(
  cmds.map((n) => n.kind),
  ["branch", "code"]
);
assert.equal(cmds[0].sections[0].nodes[0].op, "quickcommand.asyncSleep");
assert.equal(cmds[0].sections[1].nodes[0].input.value, "a");
const code = generateFlowsCode(flows);
assert.equal(parseCode(code, find, flows), flows);
assert.equal(parse(code)[0].nodes.length, 2);
assert.throws(() => parse("if ("));
assert.equal(
  parse("function other(x){console.log(x)}; function main(){other(1)};main()")
    .length,
  2
);
assert.equal(parse("let a=1; a++;")[0].locals[0].symbol, "a");
console.log("编排转换与画布测试通过");
import {
  appendAction,
  buildSteps,
} from "../src/js/composer/recording/steps.js";
const browserFlow = parse(
  'let inputText="a"; await utools.ubrowser.goto("https://example.org").wait("#q").value("#q",inputText).click("#submit").run()'
)[0];
assert.equal(browserFlow.nodes[0].op, "ubrowser");
assert.equal(browserFlow.nodes[0].settings.argvs.operations[1].key, "setValue");
assert.equal(
  browserFlow.nodes[0].settings.argvs.operations[1].args[1].isString,
  false
);
const recordingContext = {
  commands: [],
  customVariables: browserFlow.locals.map((p) => ({ name: p.symbol })),
};
const events = [];
for (const value of ["a", "sensitive test string"]) {
  appendAction(events, {
    kind: "value",
    value,
    selector: "#private",
    parameter: "inputText",
  });
}
assert.equal(events.length, 1);
const result = buildSteps(
  events,
  "https://example.org",
  recordingContext,
  find,
  () => {}
);
assert.equal(result.variables[0].name, "inputText2");
const actions = [];
for (const time of [5, 105])
  appendAction(actions, { kind: "mouse", x: 20, y: 10, button: "Click", time });
appendAction(actions, {
  kind: "key",
  key: "v",
  mods: ["control"],
  time: 22000,
});
const desktop = buildSteps(actions, "", recordingContext, find);
assert.equal(desktop.commands[0].argvs[0], "DoubleClick");
assert.equal(desktop.commands[1].argvs[0], 1000);
for (const cmd of desktop.commands) {
  assert.equal(parse(cmd.code)[0].nodes[0].op, cmd.value);
}
console.log("录制动作转换与参数化测试通过");
const positioned = parse(
  'console.log("first");await quickcommand.asyncSleep(500)'
);
positioned[0].nodes[0].position = { x: -110, y: 42 };
positioned[0].nodes[1].position = { x: 212, y: 60 };
const changed = parseCode(
  generateFlowsCode(positioned).replace("500", "750"),
  find,
  positioned
);
assert.deepEqual(changed[0].nodes[0].position, positioned[0].nodes[0].position);
assert.deepEqual(changed[0].nodes[1].position, { x: 212, y: 60 });
assert.equal(changed[0].nodes[1].inputs[0].value, 750);
for (const [value, source] of Object.entries({
  range: "for(let i=0;i<=9;i+=1){console.log(i)}",
  array: "for(let [i,v] of list.entries()){console.log(v)}",
  object: "for(const k in obj){const v=obj[k];console.log(v)}",
  guard:
    "try{console.log(1)}catch(err){console.log(err)}finally{console.log(2)}",
  switch: "switch(x){case 1:console.log(x);break;default:console.log(2)}",
})) {
  const parsed = parse(source);
  assert.equal(parsed[0].nodes[0].mode || parsed[0].nodes[0].kind, value);
  assert.equal(
    parse(generateFlowsCode(parsed))[0].nodes.length,
    parsed[0].nodes.length
  );
}
assert.equal(parse("for(;;)break;")[0].nodes[0].kind, "code");
const short = actions.map((e, i) => (i === 1 ? { ...e, skipWait: true } : e));
assert.equal(buildSteps(short, "", recordingContext, find).commands.length, 2);
const guarded = parse(
  "try{console.log(1)}catch(e){console.log(e)}finally{console.log(2)}"
)[0];
assert.deepEqual(
  guarded.nodes[0].sections.map((s) => s.role),
  ["try", "catch", "finally"]
);
const withResult = parse(
  "let result = await quickcommand.asyncSleep(20); console.log(result)"
);
assert.equal(withResult[0].nodes[0].output.symbol, "result");
assert.match(
  generateFlowsCode(withResult),
  /result = await quickcommand.asyncSleep\(20\)/
);

import { createTrace } from "../src/js/composer/canvas/useTrace.js";
import { editorRun, sample } from "../src/js/composer/core/trace.js";
import * as doc from "../src/js/composer/core/document.js";
import { fieldValue } from "../src/js/composer/core/ast.js";
{
  const trace = createTrace();
  const main = doc.flow();
  const source = doc.control("set");
  source.input = doc.expression("load()");
  const loop = doc.control("repeat");
  loop.mode = "array";
  loop.source = doc.reference(source.output.id);
  const branch = doc.control("branch");
  const check = branch.sections[0];
  check.test.left = doc.reference(loop.item.id, "ok");
  const message = doc.control("log");
  const field = {
    ...doc.reference(loop.item.id, 'a[0]["x-y"]'),
    fallback: "空",
  };
  message.input = { type: "template", parts: ["名称 ", field, "。"] };
  check.nodes.push(message);
  loop.sections[0].nodes.push(branch);
  const last = doc.control("log");
  last.input = doc.literal("结束");
  main.nodes.push(source, loop, last);
  const path = [
    { node: loop.id, section: loop.sections[0].id },
    { node: branch.id, section: check.id },
  ];
  const data = [
    { ok: false },
    { ok: true, a: [{ "x-y": 0 }] },
    { ok: true, a: [] },
  ];
  const original = generateFlowsCode([main]);
  let loads = 0;
  const logs = [];
  function execute(mode) {
    const command = trace.prepare(
      { flows: doc.copy([main]) },
      mode,
      "main",
      message.id,
      doc.scope(main, path, message.id),
      path
    );
    const debug = command[editorRun];
    const vars = debug.start();
    new Function("load", "console", ...Object.keys(vars), debug.code)(
      () => {
        loads++;
        return data;
      },
      { log: (x) => logs.push(x) },
      ...Object.values(vars)
    );
    assert.ok(!JSON.stringify(command).includes("名称 0。"));
  }
  execute("until");
  assert.deepEqual(logs, ["名称 0。"]);
  assert.equal(trace.records.get(loop.id).visits[0].steps.length, 2);
  assert.equal(trace.records.get(branch.id).visits[0].inputs[0][1], false);
  assert.equal(trace.lanes.has(check.id), true);
  assert.throws(() => execute("test"), /找不到上游/);
  assert.equal(loads, 1);
  assert.equal(logs.at(-1), "名称 0。");
  logs.length = 0;
  execute("run");
  assert.deepEqual(logs, ["名称 0。", "名称 空。", "结束"]);
  assert.equal(trace.records.get(message.id).count, 2);
  assert.equal(generateFlowsCode([main]), original);
  assert.ok(!original.includes("_trace_"));
  assert.equal(fieldValue(data, '[1]?.a[0]["x-y"]'), 0);
  assert.equal(fieldValue(data, "[2].a[0].missing"), undefined);
  assert.equal(sample({ apiKey: "private" }).apiKey, "〈已隐藏〉");
  assert.equal(
    sample({
      get test() {
        throw Error("getter");
      },
    }).test,
    "〈动态属性〉"
  );
  trace.clear();
  assert.equal(trace.records.size + trace.values.size + trace.lanes.size, 0);
  assert.throws(() => execute("test"), /找不到上游/);
  console.log("编排字段、变量标签、分支和循环调试、单步隔离通过");
}

import listOps from "../plugin/lib/quickcomposer/data/array.js";
import objectOps from "../plugin/lib/quickcomposer/data/object.js";
import pathOps from "../plugin/lib/quickcomposer/system/path.js";
import fileOps from "../plugin/lib/quickcomposer/file/operation.js";
import clipboard from "../plugin/lib/quickcommand/clipboard.js";
import nodeFs from "node:fs/promises";
import nodeOs from "node:os";
import nodePath from "node:path";
{
  const roots = {
    bar: {
      name: "书签",
      children: [
        {
          name: "资料",
          children: [
            { name: "教程", meta: { score: 1 }, url: "https://example.org/1" },
            { name: "文档", meta: { score: 2 }, url: "https://example.org/2" },
          ],
        },
        { children: [] },
      ],
    },
  };
  const items = listOps.tree(roots, "children", true, "name");
  assert.equal(items.length, 2);
  assert.equal(listOps.at(items).parent, "资料");
  assert.equal(listOps.at(items, -1).name, "文档");
  assert.equal(listOps.at([], 0), undefined);
  assert.equal(
    listOps.filter(items, { field: "meta.score", operator: ">", value: 1 })
      .length,
    1
  );
  assert.equal(
    listOps.find(items, { field: "url", operator: "endsWith", value: "/1" })
      .name,
    "教程"
  );
  assert.equal(listOps.find(items, "meta.score === 2").name, "文档");
  assert.deepEqual(listOps.map(items, "name"), ["教程", "文档"]);
  const rows = [
    { from: "name", to: "title" },
    { from: "url", to: "description" },
  ];
  assert.deepEqual(
    listOps.map(listOps.sort(items, "desc", "meta.score"), rows)[0],
    { title: "文档", description: "https://example.org/2" }
  );
  assert.deepEqual(objectOps.project(items[0], rows), {
    title: "教程",
    description: "https://example.org/1",
  });
  assert.throws(() => objectOps.project(items[0], [rows[0], rows[0]]), /重复/);
  assert.equal(
    objectOps.project({ list: [{ "a.b": 0 }] }, [
      { from: 'list[0]["a.b"]', to: "" },
    ]),
    0
  );
  assert.equal(
    pathOps.withExtension("/mp4/demo.clip.mov", "jpg"),
    "/mp4/demo.clip.jpg"
  );
  assert.equal(
    clipboard.clipboardContent(
      [],
      () => null,
      () => "  "
    ).kind,
    "empty"
  );
  assert.equal(
    clipboard.clipboardContent(
      [],
      () => null,
      () => "内容"
    ).kind,
    "text"
  );
  assert.equal(
    clipboard.clipboardContent([{ path: "/folder", isDirectory: true }]).kind,
    "directory"
  );
  assert.equal(clipboard.clipboardContent([{ path: "/file" }]).kind, "file");
  const dir = await nodeFs.mkdtemp(
    nodePath.join(nodeOs.tmpdir(), "composer-data-")
  );
  try {
    const filePath = nodePath.join(dir, "test.bin");
    const io = (operation, opts) =>
      fileOps.operation({ filePath, operation, ...opts });
    assert.equal((await io("detect")).kind, "missing");
    await nodeFs.writeFile(filePath, Buffer.from([0, 1, 2]));
    assert.equal((await io("detect")).kind, "binary");
    for (const bytes of [
      Buffer.from("测试"),
      Buffer.from("\uFEFF测试", "utf16le"),
      Buffer.from("\uFEFF测试", "utf16le").swap16(),
    ]) {
      await nodeFs.writeFile(filePath, bytes);
      assert.equal((await io("detect")).kind, "text");
      assert.equal(await io("read", { encoding: "auto" }), "测试");
    }
    const png =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvRtgAAAABJRU5ErkJggg==";
    assert.equal(clipboard.clipboardContent([], () => png).kind, "image");
    await io("write", { content: png, encoding: "image" });
    assert.equal((await io("detect")).kind, "image");
    await assert.rejects(
      io("write", { content: "invalid", encoding: "image" })
    );
    assert.equal(await io("read", { encoding: "image" }), png);
  } finally {
    await nodeFs.rm(dir, { recursive: true, force: true });
  }
  console.log("列表、树形数据、映射、剪贴板和文件类型测试通过");
}

import vm from "node:vm";
import { createHash } from "node:crypto";
import coding from "../plugin/lib/quickcomposer/coding/hash.js";
import { createRunContext } from "../plugin/lib/run/runContext.js";
import { examples, examplesFor } from "../src/js/composer/examples.js";
import stringOps from "../plugin/lib/quickcomposer/data/string.js";

{
  const gallery = new Map(
    examples.flatMap((group) =>
      group.items.map((item) => [item.label, item.build])
    )
  );
  assert.equal(stringOps.removeWhitespace("SF 12\r\nYT 34"), "SF12\r\nYT34");
  assert.equal(stringOps.removeWhitespace("SF 12\nYT 34", false), "SF12YT34");
  async function runExample(label, options = {}) {
    const main = doc.flow();
    const { nodes, child } = gallery.get(label)([main]);
    main.nodes = nodes;
    const flows = child ? [main, child] : [main];
    flows.forEach(doc.namePorts);
    const code = generateFlowsCode(doc.copy(flows));
    const messages = [];
    const data = {
      array: listOps,
      string: stringOps,
      htmlParser(html, selector, field) {
        assert.equal(selector, "article.product_pod h3 a");
        assert.equal(field, "title");
        return Array.from(html.matchAll(/title="([^"]+)"/g), (m) => m[1]);
      },
    };
    const axios = {
      async get(url, config) {
        assert.equal(url, "https://books.toscrape.com/");
        assert.equal(config.responseType, "text");
        if (options.offline) throw Error("offline");
        return {
          data: '<article class="product_pod"><h3><a title="示例书"></a></h3></article>',
        };
      },
    };
    await vm.runInNewContext(code, {
      quickcomposer: { data, invoke: options.invoke, ...options.composer },
      quickcommand: options.command,
      utools: { ubrowser: options.browser, ...options.utools },
      axios,
      console: { log: (v) => messages.push(structuredClone(v)) },
    });
    return messages;
  }
  for (const platform of ["macOS", "Windows", "Linux"]) {
    const groups = examplesFor(platform);
    const items = groups.flatMap((group) => group.items);
    assert.deepEqual(
      items.filter((item) => item.platform).map((item) => item.platform),
      platform === "macOS" ? [platform, platform] : [platform]
    );
    for (const item of items) {
      const main = doc.flow();
      const { nodes, child } = item.build([main]);
      main.nodes = nodes;
      const flows = child ? [main, child] : [main];
      flows.forEach(doc.namePorts);
      new vm.Script(generateFlowsCode(flows));
      assert.notEqual(item.build().nodes[0].id, nodes[0].id);
    }
  }
  assert.deepEqual(await runExample("逻辑控制"), [
    [
      "85 分 · 通过",
      "格式错误，请检查本行 JSON",
      "48 分 · 继续练习",
      "60 分 · 通过",
    ],
  ]);
  for (const [comments, consent] of [
    ["", false],
    ["不错", false],
    ["不错", true],
  ]) {
    let focused = false;
    let asked = false;
    let sent = false;
    const messages = await runExample("B 站视频评论 AI 分析（CDP）", {
      composer: {
        coding: { urlEncode: encodeURIComponent },
        browser: {
          startClient(options) {
            assert.equal(options.useSingleUserDataDir, true);
          },
          createNewTab(url) {
            assert.equal(
              url,
              "https://search.bilibili.com/video?keyword=utools"
            );
          },
          waitForElement() {},
          executeScript(tab, script, args) {
            assert.equal(tab.by, "active");
            new vm.Script("(async () => {" + script + "})");
            if (args.selector) {
              assert.match(script, /link.click/);
              return;
            }
            return comments;
          },
        },
      },
      command: {
        asyncSleep() {},
        focusPlugin() {
          focused = true;
        },
        showSystemConfirmBox() {
          assert.ok(focused);
          asked = true;
          return consent;
        },
        askAI({ prompt }) {
          sent = true;
          assert.equal(prompt, comments);
          return { success: true, result: "<think>内部内容</think>  分析完成" };
        },
      },
    });
    assert.ok(focused);
    assert.equal(asked, !!comments);
    assert.equal(sent, consent);
    if (consent) assert.equal(messages.at(-1), "分析完成");
  }
  const moves = [];
  const input = await runExample("模拟键盘鼠标操作", {
    command: {
      asyncSleep() {},
      showSystemInputBox(fields, title, keys) {
        assert.equal(fields[0].label, "观察自动输入，也可以修改后点确定");
        assert.equal(title, "键盘练习");
        return [keys];
      },
    },
    utools: {
      getPrimaryDisplay: () => ({ bounds: {x:0,y:0,width:1200,height:900} }),
      getCursorScreenPoint: () => ({ x:10,y:20 }),
      simulateMouseMove: (x,y) => moves.push([x,y]),
    },
  });
  assert.equal(moves.length,74);
  assert.deepEqual(moves[0],[780,450]);
  assert.deepEqual(moves[72],moves[0]);
  assert.deepEqual(moves.at(-1),[10,20]);
  assert.deepEqual(input,["123"]);
  const first = gallery.get("调用子流程与快捷命令")([]);
  const second = gallery.get("调用子流程与快捷命令")([first.child]);
  assert.notEqual(first.child.name, second.child.name);
  assert.notEqual(first.child.id, second.child.id);
  assert.deepEqual(await runExample("网页爬虫"), [["示例书"]]);
  assert.deepEqual(await runExample("网页爬虫", { offline: true }), [
    "网页请求失败，以下书名来自内置样本",
    ["海边日记", "漫步星空", "城市速写"],
  ]);
  const steps = [];
  const browser = { run: async () => [] };
  for (const method of ["goto", "wait", "click", "value"]) {
    browser[method] = (...args) => {
      steps.push([method, ...args]);
      return browser;
    };
  }
  assert.deepEqual(await runExample("uBrowser 模拟操作", { browser }), [
    "已填写练习表单，未提交",
  ]);
  assert.deepEqual(
    steps.filter(([action]) => action !== "wait"),
    [
      ["goto", "https://www.selenium.dev/selenium/web/web-form.html"],
      ["click", "#my-check-2"],
      ["click", "#my-radio-2"],
      ["value", "#my-text-id", "QuickCommand"],
      ["value", 'textarea[name="my-textarea"]', "已完成两次点击和两处输入。"],
    ]
  );
  const builtIn = JSON.parse(
    await nodeFs.readFile(
      new URL("../src/json/default_textManipulation.json", import.meta.url),
      "utf8"
    )
  );
  const copies = [];
  async function invoke(id, payload) {
    assert.equal(id, builtIn.features.code);
    const output = [];
    await vm.runInNewContext(builtIn.cmd, {
      Buffer,
      quickcomposer: { coding },
      quickcommand: {
        enterData: { payload },
        showSelectList: async (items) => {
          assert.equal(
            items.find((item) => item.title === "计算 MD5").description,
            createHash("md5").update(payload).digest("hex")
          );
          return items.find((item) => item.title === "全部大写");
        },
      },
      utools: { copyText: (text) => copies.push(text) },
      console: { log: (v) => output.push(v) },
    });
    return output;
  }
  assert.deepEqual(await runExample("调用子流程与快捷命令", { invoke }), [
    "编号 AB-01、CD-02",
  ]);
  assert.deepEqual(copies, ["编号 AB-01、CD-02"]);
  assert.deepEqual(
    await runExample("调用子流程与快捷命令", { invoke: async () => [] }),
    ["未选择处理结果"]
  );
  assert(!gallery.has("标签去重"));
  console.log("画布案例、子流程重名和离线样本测试通过");
}

{
  // Keep the child suspended while checking both the current step and its caller.
  const trace = createTrace(),
    main = doc.flow(),
    child = doc.flow("child");
  const wait = doc.node("task", "等待", {
    op: "pause",
    wait: "await",
    inputs: [],
  });
  const call = doc.node("call", "调用", { target: child.id, bindings: {} });
  const end = doc.control("log");
  main.nodes.push(call, end);
  child.nodes.push(wait);
  function start() {
    const command = trace.prepare({ flows: [main, child] }, "run");
    const plan = command[editorRun],
      context = createRunContext();
    let release;
    const done = vm.runInNewContext(plan.code, {
      ...plan.start({}, context),
      pause: () =>
        new Promise((resolve) => {
          release = resolve;
        }),
      console: { log() {} },
    });
    assert.equal(trace.running.value.flow, child.id);
    assert.equal(trace.running.value.id, wait.id);
    assert.equal(trace.running.value.callers[0].id, call.id);
    return { context, release, done };
  }
  const old = start(),
    next = start();
  old.context.abort();
  old.release();
  await old.done;
  assert.equal(trace.running.value.id, wait.id);
  next.release();
  await next.done;
  assert.equal(trace.running.value.id, end.id);
  next.context.finish();
  assert.equal(trace.running.value, null);
  const stopped = start();
  stopped.context.abort();
  assert.equal(trace.running.value, null);
  stopped.release();
  await stopped.done;
  assert.equal(trace.running.value, null);
  const failed = start();
  failed.context.finish({ status: "error" });
  failed.release();
  await failed.done;
  assert.equal(trace.running.value, null);
}

import {
  aiCode,
  aiForm,
  normalizeAICommand,
} from "../src/js/composer/core/askAI.js";
import { upgrade } from "../src/js/composer/core/legacy.js";
import { aiCommands } from "../src/js/composer/commands/aiCommands.js";
{
  const def = aiCommands.commands[0];
  const old = {
    ...def,
    argvs: {
      content: {
        role: "translate",
        prompt: { __varInputVal__: true, isString: false, value: "input" },
      },
      apiConfig: { model: "old", apiType: "utools" },
    },
    code: 'quickcommand.askAI({role:"translate",prompt:input},{model:"old",apiType:"utools"})',
  };
  const n = upgrade([{ commands: [old] }], () => def)[0].nodes[0];
  assert.doesNotMatch(n.expression, /old|apiType/);
  assert.equal(old.argvs.apiConfig.model, "old");
  const args = aiForm(n.settings.argvs);
  const invoke = (a) =>
    Function(
      "quickcommand",
      "input",
      "config",
      "return " + aiCode(a)
    )({ askAI: (...values) => values }, "内容", { model: "chosen" });
  assert.deepEqual(invoke(args), [{ role: "translate", prompt: "内容" }, {}]);
  const linked = aiForm({ ...args, apiConfig: { configId: "local" } });
  assert.deepEqual(invoke(aiForm(null, aiCode(linked)))[1], {
    configId: "local",
  });
  assert.doesNotMatch(aiCode(linked), /apiUrl|apiToken|old/);
  const firstVersion = aiForm({
    content: { presetPrompt: "summarize", prompt: "原文" },
    apiConfig: { modelType: "ollama", model: old.argvs.content.prompt },
  });
  assert.deepEqual(invoke(firstVersion), [
    { role: "summarize", prompt: "原文" },
    {},
  ]);
  assert.deepEqual(invoke(aiForm(null, old.code)), invoke(args));
  const imported =
    parse(`let input="内容"; let response=await quickcommand.askAI(
    {prompt:input,role:"translate",context:[{role:"assistant",content:""}]},config,
    {showProcessBar:false,onStream: (s) => s})`);
  const ai = imported[0].nodes[0];
  assert.equal(ai.kind, "extension");
  const form = aiForm(ai.settings.argvs);
  assert.equal(form.content.prompt.binding.source, imported[0].locals[0].id);
  form.content.system.value = "只回答\n原文";
  form.content.images = ["data:image/png;base64,YQ=="];
  const [content, model, opts] = invoke(form);
  assert.deepEqual(content.context, [{ role: "assistant", content: "" }]);
  assert.equal(content.system, form.content.system.value);
  assert.deepEqual(content.images, form.content.images);
  assert.equal(model.model, "chosen");
  assert.equal(opts.showProcessBar, false);
  assert.equal(opts.onStream("a"), "a");
  ai.expression = aiCode(form);
  assert.match(generateFlowsCode(imported), /await quickcommand.askAI/);
  assert.equal(
    parse('await quickcommand.askAI({...args,prompt:"hello"})')[0].nodes[0]
      .kind,
    "code"
  );
}

{
  const ask = "quickcommand.askAI";
  const content = { prompt: "文本", role: "translate" };
  const snapshot = {
    id: "own",
    apiToken: "secret",
    apiKey: "private",
    apiUrl: "https://example.invalid",
    model: "old",
  };
  const code =
    'quickcommand.askAI({prompt:"文本",role:"translate"},' +
    JSON.stringify(snapshot) +
    ",{showProcessBar:false})";
  const legacy = { value: ask, argvs: { content, apiConfig: snapshot }, code };
  const args = { content, apiConfig: { configId: "own" } };
  const linked = {
    kind: "extension",
    op: ask,
    settings: { argvs: args },
    expression: aiCode(args),
  };
  const command = {
    program: "quickcompose",
    cmd: code,
    flows: [
      { commands: [legacy] },
      {
        version: 2,
        nodes: [
          {
            kind: "branch",
            sections: [
              {
                nodes: [
                  linked,
                  {
                    ...linked,
                    disabled: true,
                    settings: { argvs: legacy.argvs },
                    expression: code,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  normalizeAICommand(command, new Set(["own"]));
  assert.deepEqual(legacy.argvs.apiConfig, {});
  assert.match(legacy.code, /showProcessBar:false/);
  assert.doesNotMatch(
    JSON.stringify(command),
    /secret|private|apiUrl|example.invalid/
  );
  assert.deepEqual(linked.settings.argvs.apiConfig, { configId: "own" });
  assert.match(linked.expression, /own/);
  const shared = JSON.parse(JSON.stringify(command));
  normalizeAICommand(shared, new Set(["other"]));
  assert.doesNotMatch(JSON.stringify(shared), /configId|own/);
  const imported = parse("await " + code);
  assert.doesNotMatch(JSON.stringify(imported), /secret|private|apiUrl/);
  assert.match(generateFlowsCode(imported), /showProcessBar/);
  const script = { program: "quickcommand", cmd: code };
  normalizeAICommand(script, new Set());
  assert.equal(script.cmd, code);
  console.log("旧编排、分享导入和模型引用回退测试通过");
}

import { fromOption, toOption } from "../src/js/composer/core/legacy.js";
{
  const main = doc.flow();
  const source = doc.control("set");
  source.input = doc.literal("  hello  ");
  const script = doc.node("code", "JavaScript", {
    script: "return await Promise.resolve(input.trim());",
    input: doc.reference(source.output.id),
    output: doc.port("执行结果"),
  });
  const end = doc.control("return");
  end.input = doc.reference(script.output.id);
  main.nodes.push(source, script, end);
  const compiled = generateFlowsCode([main]);
  assert.equal(await vm.runInNewContext(compiled), "hello");
  const restored = parse(compiled);
  assert.equal(
    restored[0].nodes.find((n) => n.kind === "code")?.input.type,
    "reference"
  );
  assert.equal(await vm.runInNewContext(generateFlowsCode(restored)), "hello");
  main.nodes = [
    doc.node("code", "旧脚本", { script: "const shared = 41;" }),
    doc.node("code", "读取上游", { script: "return shared + 1;" }),
  ];
  assert.equal(vm.runInNewContext(generateFlowsCode([main])), 42);
  const mixed = { type: "template", parts: ["123", script.input, "123"] };
  const dict = fromOption({
    a: { __varInputVal__: true, binding: mixed },
    b: { __varInputVal__: true, binding: doc.literal(false) },
  });
  assert.deepEqual(fromOption(toOption(dict)), dict);
}

// 连续滚动跨越采样周期时只保留最终位置，横坐标为零也应保留。
{
  const moves = [];
  for (const y of [100, 450, 800])
    appendAction(moves, { kind: "scroll", x: 0, y, time: y / 5 });
  assert.equal(moves.length, 1);
  const { generateUBrowserCode } = await import(
    "../src/js/composer/generateUBrowserCode.js"
  );
  const { commands } = buildSteps(
    moves,
    "https://example.org",
    recordingContext,
    find,
    generateUBrowserCode
  );
  assert.match(commands[0].code, /\.scroll\(0, 800\)/);
  const [step] = parse("await " + commands[0].code)[0].nodes;
  assert.deepEqual(step.settings.argvs.operations, [
    { key: "scrollToPosition", value: "scroll", args: [0, 800] },
  ]);
}

import { editFlows, readCanvas } from "../src/js/composer/core/aiFlow.js";
{
  const catalog = () => ({
    create(op) {
      if (!op.startsWith("@")) throw Error("未知节点");
      if (op === "@code")
        return doc.node("code", "JavaScript", {input:doc.literal(""), output:doc.port("结果"), script:""});
      return doc.control(op.slice(1));
    },
  });
  const insert = (node) => ({ action: "insert", node });
  const show = (input) => ({ op: "@log", input });
  const original = [doc.flow()];
  const loop = {
    op: "@repeat",
    mode: "array",
    source: { $ref: "成绩" },
    sections: [
      {
        nodes: [
          {
            op: "@branch",
            sections: [
              { test: [{ $ref: "当前项" }, ">=", 60], nodes: [show("通过")] },
              { nodes: [show("继续练习")] },
            ],
          },
        ],
      },
    ],
  };
  const scriptDraft = await editFlows(original, [
    insert({op:"@set", input:"a", as:"甲"}),
    insert({op:"@code", input:[{$ref:"甲"}, "b"],script:"return input.join('-')", as:"输出"}),
    insert(show({$ref:"输出"})),
  ],catalog);
  const patch = {action:"patch_script", id:scriptDraft[0].nodes[1].id, oldText:"'-'",newText:"'/'"};
  const patched = await editFlows(scriptDraft,[patch],catalog);
  await assert.rejects(editFlows(patched,[patch],catalog),/不存在或不唯一/);
  await assert.rejects(editFlows(scriptDraft,[patch,{...patch,oldText:"'/'",newText:"("}],catalog));
  const generated = await editFlows(
    original,
    [insert({ op: "@set", input: [85, 48, 98], as: "成绩" }), insert(loop)],
    catalog
  );
  assert.equal(original[0].nodes.length, 0);
  const run = async (flows) => {
    const messages = [];
    await vm.runInNewContext(generateFlowsCode(flows), {
      console: { log: (m) => messages.push(m) },
    });
    return messages;
  };
  assert.deepEqual(await run(scriptDraft), ["a-b"]);
  assert.deepEqual(await run(patched), ["a/b"]);
  assert.deepEqual(await run(generated), ["通过", "继续练习", "通过"]);
  const collect = {
    op: "@repeat",
    mode: "array",
    source: ["a", "b"],
    as: "列表",
    sections: [
      {
        nodes: [{ op: "@set", input: { $ref: "当前项" }, as: "内容" }],
        yield: { $ref: "内容" },
      },
    ],
  };
  const gathered = await editFlows(
    original,
    [insert(collect), insert(show({ $ref: "列表" }))],
    catalog
  );
  assert.deepEqual(doc.copy(await run(gathered)), [["a", "b"]]);
  await assert.rejects(
    editFlows(
      original,
      [insert({ ...collect, sections: [{ nodes: [] }] })],
      catalog
    ),
    /yield/
  );
  await assert.rejects(
    editFlows(original, [insert({ ...collect, as: undefined })], catalog),
    /as/
  );
  const [scores, repeat] = readCanvas(generated)[0].nodes;
  const section = repeat.sections[0].nodes[0].sections[0];
  const id = section.nodes[0].id;
  const modified = await editFlows(
    generated,
    [
      {
        action: "update",
        id,
        node: { input: { $parts: ["分数 ", { $ref: repeat.item.id }] } },
      },
    ],
    catalog
  );
  assert.deepEqual(await run(modified), ["分数 85", "继续练习", "分数 98"]);
  assert.equal(readCanvas(generated, { id }).input, "通过");
  assert.equal(modified[0].nodes[0].output.id, scores.output.id);
  // A model often sends back the exact structure it read, including a single
  // section identified by id. That must not overwrite the first section.
  const branchId = repeat.sections[0].nodes[0].id;
  const [pass, fail] = readCanvas(modified, { id: branchId }).sections;
  assert.equal(pass.test[0].$ref, repeat.item.id);
  const message = readCanvas(modified, { id }).input;
  assert.equal(message.$parts[1].$ref, repeat.item.id);
  const updateBranch = (sections) => ({
    action: "update",
    id: branchId,
    node: { sections },
  });
  const revised = await editFlows(
    modified,
    [
      updateBranch([{ id: fail.id, label: "未达标" }]),
      updateBranch([{ id: pass.id, test: [pass.test[0], ">=", 90] }]),
      { action: "update", id, node: { input: message } },
    ],
    catalog
  );
  assert.deepEqual(await run(revised), ["继续练习", "继续练习", "分数 98"]);
  const after = readCanvas(revised, { id: branchId }).sections;
  assert.equal(after[0].label, pass.label);
  assert.equal(after[1].label, "未达标");
  await assert.rejects(
    editFlows(
      revised,
      [updateBranch([{ id: "missing", label: "无效" }])],
      catalog
    ),
    /分区 ID/
  );
  const legacy = await editFlows(
    revised,
    [
      updateBranch([
        {
          test: {
            left: doc.reference(repeat.item.id),
            operator: ">=",
            right: doc.literal(80),
          },
        },
      ]),
    ],
    catalog
  );
  assert.deepEqual(await run(legacy), ["分数 85", "继续练习", "分数 98"]);
  await assert.rejects(
    editFlows(generated, [{ action: "remove", id: scores.id }], catalog),
    /找不到上游输出/
  );
  await assert.rejects(
    editFlows(
      generated,
      [{ action: "move", id: repeat.id, parent: section.id }],
      catalog
    ),
    /目标流程/
  );
  await assert.rejects(
    editFlows(generated, [insert(show({ $ref: repeat.item.id }))], catalog),
    /找不到变量/
  );
  await assert.rejects(
    editFlows(generated, [insert({ op: "unknown" })], catalog),
    /未知节点/
  );
  const moved = await editFlows(
    generated,
    [{ action: "move", id, parent: "main", index: 0 }],
    catalog
  );
  assert.deepEqual(await run(moved), ["通过", "继续练习"]);
  const child = await editFlows(
    original,
    [{ action: "add_flow", name: "format", params: ["输入"] }],
    catalog
  );
  const added = await editFlows(
    child,
    [
      {
        ...insert({ op: "@return", input: { $ref: "输入" } }),
        parent: child[1].id,
      },
    ],
    catalog
  );
  assert.equal(added[1].nodes[0].input.source, child[1].params[0].id);
  console.log("画布 AI 生成、局部编辑、作用域和原子回退通过");
}

{
  // 同一组输入覆盖旧 AI 草稿、嵌套引用及新工具的读写往返。
  const catalog = () => ({
    create(op) {
      if (op.startsWith("@")) return doc.control(op.slice(1));
      return doc.node("task", op, { op, inputs: [], wait: "await" });
    },
    fields() {
      return [{ component: "VariableInput" }, { component: "DictEditor" }];
    },
  });
  const wrap = (value) => ({ __varInputVal__: true, value });
  const insert = (node) => ({ action: "insert", node });
  const draft = await editFlows([doc.flow()], [
    insert({ op: "@set", as: "实例", input: { port: 9222, id: "tab" } }),
    insert({ op: "checkArgs", args: [
      wrap({ $ref: "实例", path: "port" }),
      { searchValue: wrap({ $ref: "实例", path: "id" }), selectors: [wrap("body")] },
    ] }),
  ], catalog);
  const step = draft[0].nodes[1];
  const { args } = readCanvas(draft, { id: step.id });
  const roundtrip = await editFlows(draft, [
    { action: "update", id: step.id, node: { args } },
  ], catalog);
  const code = generateFlowsCode(roundtrip);
  assert.doesNotMatch(code, /__varInputVal__/);
  let actual;
  await vm.runInNewContext(code, { checkArgs: (...x) => { actual = JSON.stringify(x); } });
  assert.equal(actual, JSON.stringify([9222, { searchValue: "tab", selectors: ["body"] }]));
  step.inputs[0] = {
    type: "object",
    value: { __varInputVal__: doc.literal(true), value: step.inputs[0] },
  };
  assert.throws(() => generateFlowsCode(draft), /内部变量包装/);
  assert.equal(generateFlowsCode(upgrade(draft, find)), code);
  assert.equal(step.inputs[0].type, "object");
  await assert.rejects(editFlows(draft, [
    insert({ op: "@log", input: { ...wrap("arbitrary()"), isString: false } }),
  ], catalog), /显式/);
}

// 文字使用最后一次编辑结果，普通输入和参数化输入都能编译。
{
  const typed = [];
  for (const value of ["苏", "苏州Test42"])
    appendAction(typed, {
      kind: "text",
      selector: "field1",
      value,
      parameter: "inputText",
    });
  assert.equal(typed.length, 1);
  const plan = buildSteps(typed, "", recordingContext, find);
  assert.equal(plan.variables[0].value, '"苏州Test42"');
  assert.equal(
    plan.commands[0].code,
    "utools.hideMainWindowTypeString(inputText2)"
  );
  appendAction(typed, { kind: "text", selector: "field1", value: "" });
  assert.equal(typed.length, 0);
  const { generateUBrowserCode } = await import(
    "../src/js/composer/generateUBrowserCode.js"
  );
  const scrolls = [];
  appendAction(scrolls, { kind: "scroll", selector: "#box", x: 0, y: 165 });
  appendAction(scrolls, { kind: "scroll", x: 0, y: 440 });
  const web = buildSteps(
    scrolls,
    "https://example.org",
    recordingContext,
    find,
    generateUBrowserCode
  );
  const [step] = parse("await " + web.commands[0].code)[0].nodes;
  assert.deepEqual(
    step.settings.argvs.operations.map((o) => o.key),
    ["waitElement", "scrollContainer", "scrollToPosition"]
  );
}
{
  const { layout } = await import("../src/js/composer/core/layout.js");
  const { nodes: bili } = examples.flatMap((group) => group.items)
    .find((item) => item.label === "B 站视频评论 AI 分析（CDP）").build();
  for (const vertical of [false, true]) {
    for (const capacity of [0, 5]) {
      for (const dense of [false, true]) {
        const draw = (list) => layout(list, vertical, capacity, new Map(), dense);
        const graph = draw(bili);
        assert(!graph.nodes.some((n) => n.type === "join"));
        const leaves = graph.nodes.filter((n) => !graph.edges.some((e) => e.source === n.id));
        assert.equal(leaves.length, 5);
        assert(leaves.every((n) => graph.entries.get(n.id).n.kind === "log"));
        const after = doc.control("log");
        const continued = draw([...bili, after]);
        assert(continued.edges.some((e) => e.target === after.id));
        for (const leaf of leaves)
          assert(continued.edges.some((e) => e.source === leaf.id));
      }
    }
  }
  const items = Array.from({ length: 18 }, (_, i) => ({
    id: "node" + i,
    offset: { x: 650, y: -30 },
    verticalOffset: { x: -100, y: 60 },
  }));
  const normal = layout(items).nodes;
  for (const vertical of [true, false]) {
    const clean = items.map(({id}) => ({id}));
    const wrapped = layout(clean, vertical, 5);
    const auto = layout(items, vertical, 5);
    assert.deepEqual(auto.nodes.map(n => n.position), wrapped.nodes.map(n => n.position));
    assert.equal(auto.nodes[1].draggable, true);
    assert.equal(normal[1].draggable, true);
    assert.equal(wrapped.nodes[4].data.outlet, vertical ? "right" : "bottom");
    const axis = vertical ? "y" : "x";
    assert(wrapped.nodes[5].position[axis] < wrapped.nodes[6].position[axis]);
    assert.equal(auto.edges.length, 18);
    assert.equal(auto.nodes[5].data.inlet, vertical ? "left" : "top");
    const loop = doc.control("repeat");
    const inner = doc.control("repeat");
    const guard = doc.control("guard");
    loop.sections[0].nodes.push(guard);
    guard.sections[0].nodes.push(inner);
    inner.sections[0].nodes.push(...clean);
    const adjusted = new Map([[loop.id, {x: 27, y: -50}], [clean[2].id, {x: -120, y: 40}]]);
    const caught = doc.control("log"), last = doc.control("log");
    guard.sections[1].nodes.push(caught);
    guard.sections[2].nodes.push(last);
    const graph = layout([loop], vertical, 4, adjusted);
    const byId = new Map(graph.nodes.map(n => [n.id, n]));
    const frame = byId.get("frame:" + loop.id);
    const nested = byId.get("frame:" + inner.id);
    assert.ok(frame && nested);
    for (const item of clean) {
      const {x,y} = byId.get(item.id).position;
      for (const box of [frame,nested]) {
        assert(x >= box.position.x && y >= box.position.y);
        assert(x + 242 <= box.position.x + box.data.width);
        assert(y + 170 <= box.position.y + box.data.height);
      }
    }
    assert(!graph.nodes.some(n => n.type === "lane"));
    const cross = vertical ? "x" : "y";
    assert(byId.get(inner.id).position[cross] < byId.get(caught.id).position[cross]);
    assert(graph.edges.some(e => e.source === guard.id && e.sourceHandle === guard.sections[1].id && e.target === caught.id));
    assert(graph.edges.some(e => e.source === "join:" + guard.id && e.target === last.id));
    inner.folded = true;
    assert.equal(layout([loop], vertical, 4).nodes.filter(n => n.type === "frame").length, 1);
  }
  assert.deepEqual(layout(items).nodes, normal);
}
// macOS 录制：弹窗控件按名称回放，搜索和结果行共享输入变量。
{
  const actions = [];
  const win = {
    app: "Microsoft Edge",
    id: "com.microsoft.edgemac",
    windowTitle: "历史记录",
  };
  const record = (event) =>
    appendAction(actions, { time: actions.length * 500, ...event });
  record({ kind: "focus", app: win.id, windowId: 4321 });
  record({
    kind: "element",
    target: { op: "pressButton", app: win.app, id: win.id, name: "历史记录" },
  });
  record({
    kind: "element",
    target: {
      ...win,
      op: "clickElement",
      kind: "AXTabButton",
      name: "全部",
      index: 1,
    },
  });
  record({ kind: "mouse", button: "Click", x: 30, y: 10, inputTarget: true });
  for (const value of ["火", "火山"])
    record({
      kind: "text",
      selector: "field2",
      parameter: "inputText",
      value,
      target: { ...win, op: "fillInput", name: "搜索历史记录", index: 1 },
    });
  record({
    kind: "element",
    readPage: true,
    target: {
      ...win,
      op: "clickRow",
      index: 1,
      filtered: true,
      source: "field2",
      link: true,
    },
  });
  assert.equal(actions.length, 5);
  const build = () => buildSteps(actions, "", recordingContext, find);
  const { commands, variables } = build();
  const flows = upgrade([{ commands, customVariables: variables }], find);
  const n = flows[0].nodes;
  assert.deepEqual(
    n.map((v) => v.op?.split(".").pop() || v.kind),
    [
      "launch",
      "pressButton",
      "waitElement",
      "clickElement",
      "fillInput",
      "clickRow",
      "readPage",
      "return",
    ]
  );
  assert.equal(n[0].inputs[0].value, win.id);
  assert.equal(n[1].inputs[0].value, win.id);
  assert.equal(n[1].inputs[2].value, true);
  assert.equal(n[4].inputs[3].source, flows[0].locals[0].id);
  assert.equal(n[4].inputs[5].value, true);
  assert.equal(n[5].inputs[2].source, n[4].inputs[3].source);
  assert.equal(n[6].inputs[1].source, n[5].output.id);
  assert.equal(n[7].input.source, n[6].output.id);
  assert(!generateFlowsCode(flows).includes("mouseClick"));
  actions[4].readPage = false;
  assert.equal(build().commands.length, 6);
  actions[3].skip = true;
  assert.throws(build, /筛选/);
}

// Recorded desktop actions use the same operations and argument order as manual tasks.
{
  const oldPlatform = window.processPlatform;
  const focus = { kind: "focus", app: "fixture", windowId: 42, time: 1 };
  const control = { kind: "control", app: "fixture", selector: "ok", time: 2 };
  const path = [[-30, 10, 0], [80, 40, 100]];
  const gestures = [
    { kind: "wheel", app: "fixture", x: -10, y: 20, dx: 0, dy: -120, time: 3 },
    { kind: "wheel", app: "fixture", x: -10, y: 20, dx: 0, dy: -120, time: 4 },
    { kind: "drag", app: "fixture", path, time: 5 },
  ];
  for (const [platform, expected] of Object.entries({
    darwin: [
      ["macos.app.launch", "fixture"],
      ["macos.tools.pressButton", "fixture", "ok", false, true],
    ],
    win32: [
      ["windows.window.setFocus", "42", "fixture"],
      ["windows.automation.click", "", "id", "ok", "fixture"],
      ["windows.automation.wheel", "fixture", -10, 20, 0, -240],
      ["windows.automation.drag", "fixture", JSON.stringify(path)],
    ],
    linux: [["system.os.focusX11Window", "fixture", "42"]],
  })) {
    window.processPlatform = platform;
    const actions = platform === "linux" ? [focus] : [focus, control];
    if (platform === "win32")
      for (const action of gestures) appendAction(actions, action);
    const { commands } = buildSteps(
      actions,
      "",
      recordingContext,
      find
    );
    const flows = upgrade([{ commands }], find);
    const calls = [];
    const api = {};
    for (const [op] of expected) {
      const keys = op.split(".");
      const name = keys.pop();
      const owner = keys.reduce((o, key) => (o[key] ??= {}), api);
      owner[name] = async (...args) => calls.push([op, ...args]);
    }
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
    await new AsyncFunction("quickcomposer", generateFlowsCode(flows).replace(/main\(\);$/, "return main();"))(api);
    assert.deepEqual(calls, expected);
  }
  window.processPlatform = oldPlatform;
}

{
  const oldPlatform = window.processPlatform;
  window.processPlatform = "darwin";
  const events = [];
  const app = "com.example.browser";
  const missing = { kind: "text", app, selector: "field1", missing: true, value: "" };
  const editing = [];
  appendAction(editing, missing);
  const blank = buildSteps(editing, "", recordingContext, find);
  const [pending] = upgrade([{ commands: blank.commands }], find)[0].nodes;
  assert.equal(pending.op, "quickcomposer.macos.tools.typeText");
  assert.equal(pending.inputs[1].value, "");
  assert.match(pending.label, /待补填/);
  assert.equal(blank.variables.length, 0);
  appendAction(editing, { kind: "wheel", app, x: 1, y: 2, dx: 0, dy: 10 });
  const originalTime = editing[0].time;
  appendAction(editing, { ...missing, typingCount: 4, keys: ["b", "i", "l", "i"], keyEvents: [{ code: 11, down: true, key: "b" }], time: originalTime + 1000 });
  assert.equal(editing.length, 2);
  assert.equal(editing[0].typingCount, 4);
  assert.deepEqual(editing[0].keys, ["b", "i", "l", "i"]);
  assert.deepEqual(editing[0].keyEvents, [{ code: 11, down: true, key: "b" }]);
  assert.equal(editing[0].time, originalTime);
  const withKeyHint = buildSteps(editing, "", recordingContext, find);
  assert.match(withKeyHint.commands[0].userComments, /b i l i/);
  const replayEditing = [{ ...editing[0], keys: ["b", "I", "Enter"], replayKeys: true }];
  const replayed = buildSteps(replayEditing, "", recordingContext, find);
  assert.deepEqual(
    replayed.commands.map((c) => [c.value, c.argvs.mainKey, c.argvs.modifiers.shift]),
    [
      ["quickcomposer.simulate.keyboardTap", "b", false],
      ["quickcomposer.simulate.keyboardTap", "i", true],
      ["quickcomposer.simulate.keyboardTap", "enter", false],
    ]
  );
  assert.equal(replayed.variables.length, 0);
  appendAction(editing, { kind: "text", app, selector: "field1", value: "已读到" });
  assert.equal(editing[0].typingCount, undefined);
  assert.equal(editing[0].keys, undefined);
  assert.equal(editing[0].keyEvents, undefined);
  assert.equal(editing.length, 2);
  assert.equal(editing[0].value, "已读到");
  assert.ok(!editing[0].missing);
  const secret = [missing];
  appendAction(secret, { kind: "manual", replaces: "field1" });
  assert.deepEqual(secret.map(e => e.kind), ["manual"]);
  const path = [[100, 20, 0], [125, 60, 120], [300, 60, 260]];
  for (const dy of [-20, -60, 30])
    appendAction(events, { kind: "wheel", app, x: 23, y: 42, dx: 0, dy });
  appendAction(events, { kind: "drag", app, path });
  appendAction(events, { kind: "text", app, value: "测试" });
  const { commands } = buildSteps(events, "", recordingContext, find);
  const calls = [];
  const tools = Object.fromEntries(["wheel", "drag", "typeText"].map(
    name => [name, (...args) => calls.push([name, ...args])]
  ));
  const code = generateFlowsCode(upgrade([{ commands }], find));
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  await new AsyncFunction("quickcomposer", code.replace(/main\(\);$/, "return main();"))({ macos: { tools } });
  assert.deepEqual(calls, [
    ["wheel", app, 23, 42, 0, -80],
    ["wheel", app, 23, 42, 0, 30],
    ["drag", app, JSON.stringify(path)],
    ["typeText", app, "测试"],
  ]);
  window.processPlatform = "win32";
  const winEditing = [];
  appendAction(winEditing, { kind: "text", app: "chrome", selector: "field1", missing: true, value: "", keys: ["b", "i", "l", "i"] });
  const winSteps = buildSteps(winEditing, "", recordingContext, find);
  assert.equal(winSteps.commands[0].label, "待补填 · 输入文字");
  assert.match(winSteps.commands[0].userComments, /可能受输入法影响.*b i l i/);
  const imageSteps = buildSteps(
    [{ kind: "mouse", button: "DoubleClick", x: 10, y: 20, imageTarget: { image: "data:image/jpeg;base64,AA==", threshold: 0.85, mouseAction: "doubleClick", scale: 1, region: null } }],
    "",
    recordingContext,
    find
  );
  assert.equal(imageSteps.commands[0].value, "quickcomposer.simulate.findImage");
  assert.equal(imageSteps.commands[0].argvs.threshold, 0.85);
  assert.equal(imageSteps.commands[0].argvs.mouseAction, "doubleClick");
  window.processPlatform = oldPlatform;
}
