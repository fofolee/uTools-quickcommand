import { createTrace } from "../src/js/composer/canvas/useTrace.js";
import { editorRun } from "../src/js/composer/core/trace.js";
import { overview } from "../src/js/composer/core/overview.js";
import { describeNode, outputNames } from "../src/js/composer/core/summary.js";
import { layout } from "../src/js/composer/core/layout.js";
import { connectInput } from "../src/js/composer/core/connect.js";
import assert from "node:assert/strict";
import vm from "node:vm";
import { importScript as parse } from "../src/js/composer/core/importScript.js";
import { compile as generateFlowsCode } from "../src/js/composer/core/compile.js";
import { upgrade } from "../src/js/composer/core/legacy.js";
import {
  cloneNode,
  scope,
  walk,
  control,
  port,
  reference,
  literal,
  node,
  flow,
  hostPorts,
} from "../src/js/composer/core/document.js";

{
  const f = flow(),
    trace = createTrace(),
    log = control("log");
  const task = (op) => node("task", op, { op, inputs: [], output: port() });
  const command = task("runCommand"),
    trim = task("quickcomposer.data.string.trim");
  f.nodes = [command, trim, log];
  let calls = 0;
  connectInput(trim, command);
  connectInput(log, trim);
  const run = (mode) => {
    const plan = trace.prepare(
      { flows: [f] },
      mode,
      f.id,
      log.id,
      [command.output, trim.output],
      []
    )[editorRun];
    const messages = [];
    vm.runInNewContext(plan.code, {
      ...plan.start({}),
      runCommand() {
        calls++;
        return " test ";
      },
      quickcomposer: { data: { string: { trim: (text) => text.trim() } } },
      console: { log: (value) => messages.push(value) },
    });
    return messages;
  };
  assert.throws(() => run("test"), /找不到上游输出/);
  assert.equal(calls, 0);
  assert.deepEqual(run("until"), ["test"]);
  assert.equal(calls, 1);
  assert.throws(() => run("test"), /找不到上游输出/);
  assert.equal(calls, 1);
}

{
  const trace = createTrace(),
    f = flow(),
    source = control("set"),
    log = control("log");
  f.nodes = [source, log];
  source.input = literal("旧路径");
  log.input = reference(source.output.id);
  const run = (mode, payload) => {
    const plan = trace.prepare(
      { flows: [f] },
      mode,
      f.id,
      log.id,
      [source.output, ...hostPorts],
      []
    )[editorRun];
    assert.ok(!("previous" in plan));
    const entry = { payload, type: "text" };
    const messages = [];
    vm.runInNewContext(plan.code, {
      ...plan.start(entry),
      quickcommand: { enterData: entry },
      console: { log: (v) => messages.push(v) },
    });
    return messages;
  };
  assert.deepEqual(run("run", "旧触发"), ["旧路径"]);
  source.input = literal("新路径");
  assert.equal(trace.values.get(source.output.id), "旧路径");
  assert.deepEqual(run("test", "当前触发"), ["新路径"]);
  log.input = reference("enter.payload");
  assert.deepEqual(run("test", "新触发"), ["新触发"]);
  log.input = reference("");
  assert.throws(() => run("test"), /请选择引用来源/);

  const sub = flow("child"),
    param = port(),
    childLog = control("log");
  sub.params = [param];
  childLog.input = reference(param.id);
  sub.nodes = [childLog];
  trace.values.set(param.id, "上一次调用");
  const child = (mode) =>
    trace.prepare(
      { flows: [flow(), sub] },
      mode,
      sub.id,
      childLog.id,
      [param],
      []
    );
  assert.throws(() => child("test"), /找不到上游输出/);
  assert.throws(() => child("until"), /从主流程运行/);
}

{
  const summary = (op, ...rest) =>
    describeNode({
      kind: "task",
      op: "quickcomposer.data.array." + op,
      inputs: [literal([]), ...rest],
    });
  assert.equal(summary("at", literal(2)), "取第 3 项");
  assert.equal(
    summary("sort", literal("desc"), literal("score")),
    "score · 降序"
  );
  assert.equal(
    summary("filter", {
      type: "object",
      value: {
        field: literal("score"),
        operator: literal(">"),
        value: literal(60),
      },
    }),
    "score 大于 60"
  );
}

async function execute(flows) {
  const captured = [];
  const script = generateFlowsCode(flows);
  await vm.runInNewContext(
    script,
    { console: { log: (x) => captured.push(x) } },
    { timeout: 500 }
  );
  return captured;
}
for (const [source, expected] of [
  [
    "let n=3; if(n<1){console.log(0)}else if(n>2){console.log(n)}else{console.log(1)}",
    [3],
  ],
  ["let n=0;while(n<3){n++;console.log(n)}", [1, 2, 3]],
  [
    "for(let i=0;i<=4;i+=1){if(i===2){continue}if(i===4){break}console.log(i)}",
    [0, 1, 3],
  ],
  [
    'for(let [i,item] of ["a","b"].entries()){console.log(item+i)}',
    ["a0", "b1"],
  ],
  ["let obj={k:2};for(const k in obj){const v=obj[k];console.log(v)}", [2]],
  [
    "switch(2){case 1:console.log(1);break;case 2:console.log(2);default:console.log(3)}",
    [2, 3],
  ],
  [
    'try{throw Error("test")}catch(e){console.log(e.message)}finally{console.log(2)}',
    ["test", 2],
  ],
  [
    "function plus(n){return n+1} function main(){console.log(plus(2))}main()",
    [3],
  ],
  [
    "async function double(n){return 2*n} async function main(){console.log(await double(3))}main()",
    [6],
  ],
]) {
  const flows = parse(source);
  const doc = upgrade(JSON.parse(JSON.stringify(flows)));
  assert.equal(generateFlowsCode(doc), generateFlowsCode(flows));
  assert.deepEqual(await execute(doc), expected);
  assert.deepEqual(await execute(parse(generateFlowsCode(doc))), expected);
  const ids = [...walk(doc[0].nodes)].map((n) => n.id);
  assert.equal(new Set(ids).size, ids.length);
}
const [main] = parse(
  "if(true){console.log(1)}else{console.log(2)}console.log(result)"
);
const [block, last] = main.nodes;
for (const [i, s] of block.sections.entries()) {
  s.nodes = upgrade([
    {
      commands: [
        {
          id: "op" + i,
          code: "Promise.resolve({x:" + (i + 1) + "})",
          asyncMode: "await",
          outputVariable: { name: "data", details: { x: "result" } },
        },
      ],
    },
  ])[0].nodes;
}
assert.deepEqual(await execute([main]), [1]);
block.sections[0].test.left = literal(false);
assert.deepEqual(await execute([main]), [2]);
block.sections.pop();
assert.deepEqual(await execute([main]), [undefined]);
const copied = cloneNode(block);
assert.notEqual(copied.id, block.id);
assert.notEqual(copied.sections[0].nodes[0].id, block.sections[0].nodes[0].id);
assert.deepEqual(scope(main, [], last.id), []);
const [loop] = parse("for(let i=0;i<=2;i+=1){console.log(i)}console.log(0)");
const [cycle, end] = loop.nodes;
assert.equal(
  scope(loop, [{ node: cycle.id, section: cycle.sections[0].id }], null)[0]
    .symbol,
  "i"
);
assert.deepEqual(scope(loop, [], end.id), []);
const callback = {
  name: "main",
  commands: [
    {
      code: "Promise.resolve({id:42})",
      asyncMode: "then",
      callbackFunc: "show",
      outputVariable: { details: { id: "key" } },
    },
  ],
};
const show = {
  name: "show",
  customVariables: [{ type: "param", name: "key" }],
  commands: [
    { code: "key+1", outputVariable: { name: "key" } },
    { code: "console.log(key)" },
  ],
};
assert.deepEqual(await execute(upgrade([callback, show])), [43]);
console.log("新画布控制流、跨分支输出、子流程参数及旧格式往返测试通过");
const calls = parse(
  "function double(x){return x*2}function main(){console.log(answer)}main()"
);
const action = node("call", "翻倍", {
  target: calls[1].id,
  bindings: { [calls[1].params[0].id]: literal(21) },
  output: port("答案", "answer"),
});
calls[0].nodes.unshift(action);
assert.deepEqual(await execute(calls), [42]);
calls[1].name = "multiply";
assert.match(generateFlowsCode(calls), /multiply\(21\)/);
assert.deepEqual(await execute(calls), [42]);

const points = [
  [494, 432],
  [848, 347],
  [848, 347],
  [848, 378],
  [848, 378],
  [848, 422],
  [848, 422],
  [848, 465],
  [848, 465],
];
const numeric = (x) => ({
  __varInputVal__: true,
  value: String(x),
  isString: false,
});
const click = "quickcomposer.simulate.mouseClick";
const legacy = [
  {
    id: "main",
    name: "main",
    label: "主流程",
    customVariables: [],
    commands: points.map(([x, y], i) => ({
      id: "click-" + i,
      neverHasOutput: true,
      value: click,
      subCommand: click,
      argvs: ["Click", { count: 1, x: numeric(x), y: numeric(y) }],
      code: click + '("Click",' + JSON.stringify({ count: 1, x, y }) + ")",
    })),
  },
];
const upgraded = upgrade(legacy);
function replay(doc) {
  const actual = [];
  vm.runInNewContext(
    generateFlowsCode(doc),
    {
      quickcomposer: {
        simulate: {
          mouseClick: (button, { x, y, count }) => {
            assert.equal(button, "Click");
            assert.equal(count, 1);
            actual.push([x, y]);
          },
        },
      },
    },
    { timeout: 500 }
  );
  return actual;
}
assert.deepEqual(replay(upgraded), points);
assert.deepEqual(replay(parse(generateFlowsCode(upgraded))), points);
upgraded[0].nodes[0].inputs[1].value.x = literal(123);
assert.deepEqual(replay(upgrade(JSON.parse(JSON.stringify(upgraded)))), [
  [123, 432],
  ...points.slice(1),
]);
assert.equal(legacy[0].commands[0].argvs[1].x.value, "494");

const doc = flow(),
  repeat = control("repeat"),
  branch = control("branch"),
  log = control("log");
repeat.mode = "array";
repeat.source = reference(hostPorts[0].id);
branch.sections[0].test = {
  operator: ">",
  left: reference(repeat.item.id),
  right: literal(3),
};
branch.sections[0].yield = literal("大");
branch.sections[1].yield = literal("小");
branch.output = port();
repeat.sections[0].nodes.push(branch);
repeat.sections[0].yield = reference(branch.output.id);
repeat.output = port();
log.input = reference(repeat.output.id);
doc.nodes = [repeat, log];
const events = [];
for (const data of [[doc], parse(generateFlowsCode([doc]))]) {
  vm.runInNewContext(
    generateFlowsCode(data),
    {
      quickcommand: { enterData: { payload: [2, 4] } },
      console: { log: (v) => events.push([...v]) },
    },
    { timeout: 500 }
  );
}
assert.deepEqual(events, [
  ["小", "大"],
  ["小", "大"],
]);
doc.nodes.reverse();
assert.throws(() => generateFlowsCode([doc]), /上游/);
const oldControl = (commandType, argvs) => ({
  commandType,
  argvs,
  chainId: "cond",
});
const oldIf = upgrade([
  {
    commands: [
      oldControl("if", { condition: "false" }),
      { code: "console.log(1)" },
      oldControl("else"),
      { code: "console.log(2)" },
      oldControl("end"),
    ],
  },
]);
assert.equal(oldIf[0].nodes.length, 1);
assert.deepEqual(await execute(oldIf), [2]);
assert.throws(
  () => upgrade([{ commands: [oldControl("if", { condition: "true" })] }]),
  /缺少结束/
);
doc.nodes.reverse();
const [restored] = parse(generateFlowsCode([doc]).replace('"小"', '"低"'));
const [restoredRepeat, restoredLog] = restored.nodes;
assert.equal(restoredRepeat.kind, "repeat");
assert.equal(restoredRepeat.output.id, restoredLog.input.source);
const restoredBranch = restoredRepeat.sections[0].nodes[0];
assert.equal(restoredBranch.output.id, restoredRepeat.sections[0].yield.source);
assert.equal(restoredBranch.sections[1].yield.value, "低");

// 钉住文本的配置分支以空表达式表示直接返回，不能落入后续操作。
const earlyExit = upgrade([
  {
    commands: [
      oldControl("if", { condition: "true" }),
      { value: "return", argvs: { returnValue: numeric("") }, code: "return " },
      oldControl("end"),
      { code: "console.log('unexpected')" },
    ],
  },
]);
assert.equal(earlyExit[0].nodes[0].sections[0].nodes[0].input, null);
assert.match(generateFlowsCode(earlyExit), /return;/);
assert.deepEqual(await execute(earlyExit), []);
for (const [argvs, code, expected] of [
  [{ returnValue: numeric("  ") }, "return ", undefined],
  [{ returnValue: { ...numeric(""), isString: true } }, 'return ""', ""],
  [{ returnValue: numeric(0) }, "return 0", 0],
  [{ returnValue: false }, "return false", false],
  [{}, "return;", undefined],
  [{}, "return 42;", 42],
]) {
  const data = upgrade([{ commands: [{ value: "return", argvs, code }] }]);
  assert.equal(vm.runInNewContext(generateFlowsCode(data)), expected);
}

{
  const set = control("set"),
    log = control("log"),
    repeat = control("repeat"),
    guard = control("guard"),
    branch = control("branch");
  set.input = literal(2);
  connectInput(log, set);
  connectInput(repeat, set);
  assert.deepEqual(log.input, reference(set.output.id));
  assert.deepEqual(repeat.count, literal(3));
  repeat.count = log.input;
  repeat.sections[0].nodes.push(branch);
  branch.sections[0].nodes.push(log);
  const nodes = [set, repeat, guard];
  const graph = layout(nodes);
  assert.deepEqual(
    graph.entries.get(log.id).path.map((p) => p.node),
    [repeat.id, branch.id]
  );
  assert(!graph.nodes.some(n => n.type === "lane"));
  assert.deepEqual(graph.nodes.find(n => n.id === guard.id).data.exits.map(s => s.id), guard.sections.map(s => s.id));
  assert(graph.edges.some(e => e.source === branch.id &&
    e.sourceHandle === branch.sections[0].id && e.target === log.id));
  const flows = [{ ...flow(), nodes }];
  const code = generateFlowsCode(flows);
  repeat.folded = true;
  assert.equal(layout(nodes).entries.has(log.id), false);
  assert.equal(generateFlowsCode(flows), code);
  assert.deepEqual(await execute(flows), [2, 2]);
  const message = control("log");
  connectInput(message, { ...set, disabled: true });
  assert.deepEqual(message.input, literal(""));
  const file = node("extension", "文件", {
    op: "quickcomposer.file.operation",
    settings: {},
    expression: "readFile()",
  });
  const clipboard = { ...set, op: "quickcommand.readClipboardContent" };
  for (const target of [
    file,
    ...["delete", "write:image", "transfer"].map((preset) => ({
      ...file,
      settings: { preset },
    })),
    ...["axios", "ubrowser"].map((op) => ({ ...file, op })),
    control("switch"),
    control("branch"),
    control("repeat"),
    control("return"),
    { kind: "call", bindings: { arg: literal("") } },
    { kind: "task", op: "unknown", inputs: [literal("")] },
  ]) {
    const before = structuredClone(target);
    connectInput(target, clipboard);
    assert.deepEqual(target, before);
  }
  for (const op of ["string.trim", "array.filter", "object.get"]) {
    const task = {
      kind: "task",
      op: "quickcomposer.data." + op,
      inputs: [literal(""), literal("keep")],
    };
    connectInput(task, set);
    assert.deepEqual(task.inputs, [log.input, literal("keep")]);
  }
  const assign = control("set");
  connectInput(assign, set);
  assert.deepEqual(assign.input, log.input);
  connectInput(message, { ...set, wait: "callback" });
  assert.deepEqual(message.input, literal(""));
  file.settings.argvs = [
    {
      __varInputVal__: true,
      isString: false,
      value: set.output.symbol,
      binding: log.input,
    },
  ];
  assert.throws(
    () => generateFlowsCode([{ ...flow(), nodes: [file] }]),
    /文件/
  );
}

{
  const branch = control("branch"),
    loop = control("repeat"),
    a = control("set"),
    b = control("log");
  loop.sections[0].nodes.push(branch);
  branch.sections[0].nodes.push(a);
  branch.sections[1].nodes.push(b);
  const nodes = [loop, control("guard")];
  const horizontal = layout(nodes),
    vertical = layout(nodes, true);
  const at = (id) => vertical.nodes.find((n) => n.id === id).position;
  assert.deepEqual(vertical.edges, horizontal.edges);
  assert.equal(at(a.id).y, at(b.id).y);
  assert.ok(at(a.id).x + 242 < at(b.id).x);
  assert.ok(at(loop.id).y < at(branch.id).y && at(branch.id).y < at(a.id).y);
  assert.ok(at("join:" + branch.id).y < at(nodes[1].id).y);
  const task = node("task", "测试", {
    op: "example.transform",
    inputs: [literal("输入内容"), literal(0)],
  });
  assert.equal(describeNode(task), "输入内容 · 0");
  task.note = "说明";
  assert.equal(describeNode(task), "说明");
  task.note = "";
  task.inputs = [reference(a.output.id)];
  const names = outputNames(nodes);
  assert.equal(describeNode(task, names), "设置变量 · 结果");
  const file = node("extension", "文件", {
    settings: {
      argvs: { operation: "read", filePath: { binding: task.inputs[0] } },
    },
  });
  assert.equal(describeNode(file, names), "读取 · 设置变量 · 结果");
}

{
  const main = flow(),
    child = flow("handle", "处理"),
    branch = control("branch"),
    repeat = control("repeat");
  const call = node("call", "处理", {
    target: child.id,
    output: port(),
    fields: [port("字段")],
  });
  repeat.folded = true;
  repeat.sections[0].nodes.push(call);
  branch.sections[0].nodes.push(repeat);
  branch.sections[1].nodes.push({ ...control("set"), disabled: true });
  main.nodes.push(branch);
  let index = overview([main, child]);
  assert.equal(index.get("main").count, 4);
  assert.equal(index.get("main").outputs, 2);
  assert.equal(index.get("main").rows.find((r) => r.n === call).depth, 2);
  assert.ok(index.get(child.id).callers.has(main));
  repeat.disabled = true;
  assert.equal(overview([main, child]).get("main").outputs, 0);
  main.nodes = [{ ...control("set"), wait: "callback", callback: "handle" }];
  index = overview([main, { ...child, name: "renamed" }], [main, child]);
  assert.equal(index.get("main").outputs, 0);
  assert.ok(index.get(child.id).callers.has(main));
}

// A nested asynchronous helper must not turn a synchronous subflow into a Promise.
{
  const flows = parse(
    "function plus(){async function later(){await Promise.resolve()}return 2}function main(){console.log(plus()+1)}main()"
  );
  assert.deepEqual(await execute(flows), [3]);
  const [doc] = parse("console.log(1); let next=2; console.log(next)");
  assert.equal(doc.nodes[2].input.source, doc.nodes[1].output.id);
  assert.equal(doc.nodes[2].input.type, "reference");
  assert.deepEqual(await execute(parse(generateFlowsCode([doc]))), [1, 2]);
}
{
  const flows = parse(`
    async function child(x){return x+1}
    async function relay(x){return await child(x)}
    async function main(){
      let total=0;
      for(let i=0;i<3;i++) {total+=await relay(i)}
      console.log(total);
    }
    main()
  `);
  const [main, child, relay] = flows;
  const index = overview(flows);
  assert.ok(index.get(relay.id).callers.has(main));
  assert.ok(index.get(child.id).callers.has(relay));
  assert.equal(index.get(child.id).calledByName, true);
  assert.deepEqual(await execute(flows), [6]);
  main.nodes = [
    node("code", "脚本", {
      script: 'console.log("relay()"); obj.child(); /* child() */',
    }),
  ];
  assert.equal(overview(flows).get(main.id).targets.size, 0);
}
{
  const [old] = parse('console.log("old");let city="苏州"');
  old.nodes[1].note = "旧命令说明";
  old.nodes[0].label = "旧消息";
  const [replacement] = parse('console.log("new");let price=123', undefined, [
    old,
  ]);
  assert.equal(replacement.nodes[1].note, undefined);
  assert.equal(replacement.nodes[0].label, "显示消息");
}

{
  const { member, expr, print } = await import(
    "../src/js/composer/core/ast.js"
  );
  const read = (path, rows) =>
    vm.runInNewContext(print(member(expr("rows"), path)), { rows });
  assert.equal(read("[0]?.handle", [{ handle: 123 }]), 123);
  assert.equal(read("[0]?.handle", []), undefined);
  assert.equal(read("[0]?.handle.id", []), undefined);
  assert.throws(() => read("[0]?.handle.id", [{}]), /undefined/);
  assert.equal(read("items?.[0]?.名称", { items: null }), undefined);
  assert.equal(read("items[0].名称", { items: [{ 名称: "窗口" }] }), "窗口");
  for (const path of ["?.", "a..b", "[x]", "?.run()", "[0]?.a;run()"])
    assert.throws(() => read(path, []), /字段路径无效/);
}

// Legacy forms can include placeholder fields that never reached the host.
// Preserve explicit blanks, references and subsequent edits to sibling fields.
{
  const doc = upgrade([
    {
      name: "main",
      customVariables: [{ name: "source", type: "var", value: "42" }],
      commands: [
        {
          value: "capture",
          argvs: [
            {
              defaultPath: "",
              keep: "",
              value: numeric("source"),
              items: [{ searchValue: "", active: false }],
            },
            { "": "" },
          ],
          code: 'capture({ keep:"", value:source, items:[{active:false}] }, {})',
        },
      ],
    },
  ]);
  const args = doc[0].nodes[0].inputs;
  const capture = () => {
    let output;
    vm.runInNewContext(generateFlowsCode(doc), {
      capture: (...values) => {
        output = JSON.stringify(values);
      },
    });
    return JSON.parse(output);
  };
  assert.deepEqual(capture(), [
    { keep: "", value: 42, items: [{ active: false }] },
    {},
  ]);
  args[0].value.value = literal(7);
  assert.equal(capture()[0].value, 7);
}

// Callback mode preserves the Promise returned by the flow, without waiting
// for the launched operation. Synchronous errors become rejections.
{
  const doc = upgrade([
    {
      name: "main",
      commands: [
        { value: "start", code: "start()", argvs: [], asyncMode: "then" },
        { value: "return", code: "return 7" },
      ],
    },
  ]);
  const source = generateFlowsCode(doc);
  const result = vm.runInNewContext(source, {
    start: () => new Promise(() => {}),
  });
  assert.equal(typeof result.then, "function");
  assert.equal(await result, 7);
  await assert.rejects(
    vm.runInNewContext(source, {
      start() {
        throw Error("launch failed");
      },
    }),
    /launch failed/
  );
}

// 拖放循环时整组跟随，子节点独立拖动后内外两层边框都要留有余量。
for (const vertical of [false, true]) {
  const outer = control("repeat"), inner = control("repeat"), log = control("log");
  outer.sections[0].nodes.push(inner);
  inner.sections[0].nodes.push(log);
  const key = vertical ? "verticalOffset" : "offset";
  const before = layout([outer], vertical).nodes;
  outer[key] = { x: -92, y: 137 };
  const moved = layout([outer], vertical).nodes;
  for (const n of before.filter((n) => n.type !== "start")) {
    const p = moved.find((m) => m.id === n.id).position;
    assert.equal(p.x, n.position.x - 92);
    assert.equal(p.y, n.position.y + 137);
  }
  log[key] = { x: 425, y: -375 };
  const nodes = layout([outer], vertical).nodes;
  for (const owner of [outer, inner]) {
    const frame = nodes.find((n) => n.id === "frame:" + owner.id);
    for (const id of [owner.id, log.id]) {
      const p = nodes.find((n) => n.id === id).position;
      assert.ok(frame.position.x < p.x && frame.position.y < p.y);
      assert.ok(frame.position.x + frame.data.width > p.x + 242);
      assert.ok(frame.position.y + frame.data.height > p.y + 140);
    }
  }
}
