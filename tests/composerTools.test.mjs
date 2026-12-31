import assert from "node:assert/strict";
import {
  searchEntries,
  searchEntriesByQuery,
} from "../src/js/composer/search.js";
import image from "../plugin/lib/quickcomposer/image/index.js";
import mac from "../plugin/lib/quickcomposer/macos/tools.js";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const entries = searchEntries([
  {
    label: "图片操作",
    commands: [
      { label: "裁剪图片", value: "crop", keywords: "自动裁边" },
      { label: "自动裁边", value: "trim", keywords: "sharp 去白边" },
    ],
  },
  {
    label: "Mac自动化",
    commands: [
      {
        label: "窗口控制",
        value: "macos.show",
        subCommands: [
          { label: "显示窗口", value: "macos.show" },
          { label: "隐藏窗口", value: "macos.hide" },
        ],
      },
      {
        label: "模板",
        value: "preset",
        presets: [{ key: "example", label: "预设示例" }],
      },
    ],
  },
]);
const find = (query) =>
  searchEntriesByQuery(entries, query).map((x) => x.value);
assert.deepEqual(find("自动裁边"), ["trim", "crop"]);
assert.deepEqual(find("图像去白边"), ["trim"]);
assert.deepEqual(find("图片 sharp"), ["trim"]);
assert.deepEqual(find("窗口控制 隐藏"), ["macos.hide"]);
assert.deepEqual(find("macOS 窗口"), ["macos.show", "macos.hide"]);
assert.deepEqual(find("预设示例"), ["preset::example"]);
assert.deepEqual(find("sharp 窗口"), []);

await assert.rejects(mac.clickMenu("", "文件 > 新建"), /应用名称/);
await assert.rejects(mac.pressButton("Calculator", ""), /按钮名称/);
await assert.rejects(
  mac.clickElement("应用", "", "AXButton", "", 1),
  /控件名称/
);
await assert.rejects(mac.fillInput("应用", "", "", "文本", 1), /控件名称/);
await assert.rejects(mac.clickRow("应用", "", "搜索", 0), /序号/);
await assert.rejects(
  mac.waitElement("应用", "", "AXLink", "测试", 1.5),
  /序号/
);
await assert.rejects(mac.readPage("应用", { url: "" }), /没有可核对的网址/);
await assert.rejects(mac.spotlight("demo", "relative"), /绝对路径/);
await assert.rejects(image.compress("input", "output.png"), /uTools 8.0/);
const dir = await fs.mkdtemp(path.join(os.tmpdir(), "qc-image-"));
try {
  const output = path.join(dir, "test.JPG");
  const calls = [];
  globalThis.utools = {
    sharp: () => ({
      metadata: async () => ({}),
      rotate() {
        return this;
      },
      flatten() {
        return this;
      },
      toFormat(...args) {
        calls.push(args);
        return this;
      },
      toBuffer: async () => Buffer.from("encoded"),
    }),
  };
  assert.equal(await image.compress("input", output, 70), output);
  assert.deepEqual(calls, [["jpeg", { quality: 70 }]]);
  await assert.rejects(image.compress("input", output), /已存在/);
  assert.equal(await fs.readFile(output, "utf8"), "encoded");
  await assert.rejects(image.compress("input", output + ".txt"), /扩展名/);
  await assert.rejects(image.stitch(["one"], output), /2 到 50/);
  await assert.rejects(image.fitSize("input", output + ".png"), /JPG/);
  globalThis.utools.sharp = () => ({
    metadata: async () => ({ width: 30, height: 80, orientation: 6 }),
    rotate() {
      return this;
    },
    flatten() {
      return this;
    },
    clone() {
      return this;
    },
    toFormat(format, { quality }) {
      return { toBuffer: async () => Buffer.alloc(quality * 20) };
    },
  });
  await assert.rejects(
    image.redact("input", output, 0, 20, 20, 20),
    /超出图片边界/
  );
  const limited = await image.fitSize("input", path.join(dir, "small.jpg"), 1);
  assert.equal((await fs.stat(limited)).size, 1020);
  globalThis.utools.sharp = () => ({ metadata: async () => ({ pages: 2 }) });
  await assert.rejects(image.trim("input", output), /静态图片/);
} finally {
  delete globalThis.utools;
  await fs.rm(dir, { recursive: true, force: true });
}
console.log("画布搜索、Mac 参数校验和 Sharp 输出保护通过");

import vm from "node:vm";
// 拾取与执行必须按同一顺序查找，列表序号只统计满足上游筛选的行。
{
  const source = await fs.readFile(
    new URL("../plugin/lib/quickcomposer/macos/controls.jxa", import.meta.url),
    "utf8"
  );
  const win = {
    AXRole: "AXWindow",
    AXTitle: "历史记录",
    AXSubrole: "AXUnknown",
  };
  const root = { AXFocusedWindow: win, AXChildren: [win] };
  const row = (title) => ({ AXRole: "AXRow", AXTitle: title, AXWindow: win });
  const target = row("火山方舟");
  win.AXChildren = [row("其他"), row("火山引擎"), target];
  const ax = vm.createContext({
    ObjC: { import() {} },
    $: { AXUIElementCreateApplication: () => root, CFEqual: Object.is },
  });
  vm.runInContext(source, ax);
  ax.attr = ax.text = (el, key) => el[key];
  ax.children = (el) => el.AXChildren || [];
  const mouseEvents = [];
  ax.ensureFront = () => {};
  ax.geometry = (_, key) => key === "AXSize" ? [50, 40] : [120, 200];
  Object.assign(ax.$, {
    CGPointMake: (x, y) => [x, y],
    CGEventCreateMouseEvent: (_, type, pt) => [type, ...pt],
    CGEventPost: (_, event) => mouseEvents.push(event),
  });
  assert.equal(ax.elementAction(root, "clickElement", {
    kind: "AXRow", name: "火山方舟", index: 1, windowTitle: "",
    mouse: true, moveOnly: true,
  }), "火山方舟");
  assert.deepEqual(mouseEvents, [[5, 140, 220]]);
  const picked = ax.pickedFields(
    "clickRow",
    { el: target, kind: "AXRow" },
    "火山"
  );
  assert.equal(picked.index, 2);
  assert.equal(picked.name, "火山");
  assert.equal(picked.windowTitle, "历史记录");
  const unnamed = { AXRole: "AXTextField", AXValue: "不可泄漏", AXWindow: win };
  win.AXChildren.push(
    { AXRole: "AXTextField", AXSubrole: "AXSecureTextField" },
    { AXRole: "AXTextArea" },
    { AXRole: "AXGroup", AXChildren: [unnamed] }
  );
  const elements = ax.listElements(root, "");
  assert.equal(elements.filter((i) => i.input).length, 2);
  assert.equal(elements.at(-1).inputIndex, 2);
  assert.equal(elements[elements.at(-1).parent].kind, "AXGroup");
  assert.ok(!JSON.stringify(elements).includes("不可泄漏"));
  const field = ax.pickedFields("fillInput", {
    el: unnamed, kind: "AXTextField", name: "（无名称）",
  });
  assert.equal(field.index, elements.at(-1).inputIndex);
  assert.equal(field.name, "（无名称）");
  win.AXChildren.push(...Array.from({length: 1510}, () => row("普通行")), row("末行"));
  const all = ax.listElements(root, "");
  assert.equal(all.at(-1).name, "末行");
  assert.equal(ax.locate(win, el => el.AXTitle === "末行").AXTitle, "末行");
  assert.throws(
    () => ax.pickedFields("clickRow", { el: target, kind: "AXRow" }, "其他"),
    /筛选条件/
  );
  assert(
    ax.matchesElement({ AXTitle: "搜索 历史记录" }, "AXComboBox", {
      kind: "input",
      name: "搜索历史记录",
    })
  );
}

import { previewBinding } from "../src/js/composer/canvas/previewBinding.js";
import { createTrace } from "../src/js/composer/canvas/useTrace.js";
import { editorRun } from "../src/js/composer/core/trace.js";
import {
  flow,
  control,
  node,
  port,
  scope,
  literal,
  reference,
} from "../src/js/composer/core/document.js";
{
  const f = flow(), loop = control("repeat");
  loop.count = literal(1000000);
  const after = control("log");
  f.nodes = [loop, after];
  const trace = createTrace();
  const plan = trace.prepare({ flows: [f] }, "run")[editorRun];
  const { createRunContext } = await import("../plugin/lib/run/runContext.js");
  const ctx = createRunContext();
  const vars = plan.start(null, ctx);
  assert.equal(trace.isRunning.value, true);
  setTimeout(trace.stop, 1);
  await vm.runInNewContext(plan.code, vars);
  assert.equal(ctx.isAborted, true);
  assert.equal(trace.isRunning.value, false);
  assert.equal(trace.records.has(after.id), false);
}
{
  const f = flow(),
    source = control("set"),
    menus = node("task", "读取应用菜单", {
      op: "menus",
      inputs: [],
      wait: "await",
      output: port(),
    });
  source.input = literal("计算器");
  f.nodes = [source, menus];
  const ports = scope(f, [], null),
    values = new Map([
      [source.output.id, "旧应用"],
      [menus.output.id, ["Apple", "计算器"]],
    ]);
  const preview = (input) => previewBinding(input, f, ports, values);
  assert.deepEqual(preview(reference(source.output.id)), {
    text: "计算器",
    historical: false,
  });
  assert.deepEqual(preview(reference(menus.output.id, "[1]")), {
    text: "计算器",
    historical: true,
  });
  assert.equal(preview(reference("missing")).text, "");
  values.set(menus.output.id, "〈已隐藏〉");
  assert.equal(preview(reference(menus.output.id)).text, "");
  source.input = reference(source.output.id);
  assert.equal(preview(reference(source.output.id)).text, "");
  source.input = literal("计算器");
  const trace = createTrace();
  async function fail(error) {
    const run = trace.prepare({ flows: [f] }, "run")[editorRun];
    const result = vm.runInNewContext(run.code, {
      ...run.start(),
      menus: async () => {
        throw error;
      },
    });
    await assert.rejects(result, (e) => e === error);
    return trace.records.get(menus.id).visits.at(-1).error;
  }
  assert.equal(await fail(Error("菜单不存在")), "菜单不存在");
  assert.equal(await fail(Error("token=123")), "〈已隐藏〉");
  const guard = control("guard");
  guard.sections[0].nodes = [menus];
  f.nodes = [guard];
  const plan = trace.prepare({ flows: [f] }, "run")[editorRun];
  await vm.runInNewContext(plan.code, {
    ...plan.start(),
    menus() {
      throw Error("已捕获");
    },
  });
  assert.equal(trace.records.get(menus.id).visits.at(-1).error, "已捕获");
  assert(trace.lanes.has(guard.sections.find((s) => s.role === "catch").id));
}
