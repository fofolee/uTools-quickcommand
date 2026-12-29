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
  suggest,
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
const plan = await suggest(events, async ({ prompt }) => {
  assert(!prompt.includes("private") && !prompt.includes("sensitive"));
  return {
    success: true,
    result: '{"remove":[],"names":{"0":"input;throw Error()"}}',
  };
});
const result = buildSteps(
  plan,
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
const short = await suggest(actions, async () => ({
  success: true,
  result: '{"remove":[],"skipWait":[1]}',
}));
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
import { examples } from "../src/js/composer/examples.js";
import stringOps from "../plugin/lib/quickcomposer/data/string.js";

{
  const gallery = new Map(
    examples.flatMap((group) =>
      group.items.map((item) => [item.label, item.build])
    )
  );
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
      quickcomposer: { data, invoke: options.invoke },
      utools: { ubrowser: options.browser },
      axios,
      console: { log: (v) => messages.push(structuredClone(v)) },
    });
    return messages;
  }
  assert.deepEqual(await runExample("循环与条件分支"), [
    "通过",
    "继续练习",
    "通过",
    [85, 48, 98],
  ]);
  assert.deepEqual(await runExample("调用子流程"), ["编号 AB-01、CD-02"]);
  const first = gallery.get("调用子流程")([]);
  const second = gallery.get("调用子流程")([first.child]);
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
  assert.deepEqual(await runExample("调用已有命令", { invoke }), [
    "你好，QUICKCOMMAND 2026！",
  ]);
  assert.deepEqual(copies, ["你好，QUICKCOMMAND 2026！"]);
  assert.deepEqual(
    await runExample("调用已有命令", { invoke: async () => [] }),
    ["未选择处理结果"]
  );
  assert.deepEqual(await runExample("标签去重"), ["设计、开发、测试"]);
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
