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
