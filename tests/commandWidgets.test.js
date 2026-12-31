const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const vm = require("node:vm");

const schema = require("../plugin/lib/widget/schema");
const state = require("../plugin/lib/widget/state");
const layout = require("../plugin/lib/widget/layout");
const rules = require("../plugin/lib/command/rules");
const config = require("../plugin/lib/command/config");

// 1. schema 校验
assert.equal(schema.isWidgetCommand({ program: "html" }), false);
assert.equal(schema.isWidgetCommand({ program: "html", widget: null }), false);
assert.equal(schema.isWidgetCommand({ program: "html", widget: {} }), true);
assert.deepEqual(schema.createDefaultWidget(), {
  width: 320,
  height: 220,
  alwaysOnTop: false,
  transparent: false,
});
assert.deepEqual(schema.normalizeWidget(true), schema.WIDGET_DEFAULTS);
assert.deepEqual(
  schema.normalizeWidget({ width: 400, alwaysOnTop: true, transparent: true }),
  { width: 400, height: 220, alwaysOnTop: true, transparent: true }
);
assert.throws(() => schema.normalizeWidget("bad"), /对象/);
assert.throws(() => schema.normalizeWidget({ foo: 1 }), /不支持/);
assert.throws(() => schema.normalizeWidget({ width: 50 }), /width/);
assert.throws(() => schema.normalizeWidget({ height: 9999 }), /height/);
assert.throws(() => schema.normalizeWidget({ alwaysOnTop: "yes" }), /布尔/);
assert.throws(() => schema.normalizeWidget({ transparent: 1 }), /布尔/);

// 2. state 本机存储隔离（不同步）
function createMockDbHost(nativeId, sharedDb = new Map()) {
  return {
    getNativeId: () => nativeId,
    db: {
      get: (id) =>
        sharedDb.has(id)
          ? { _id: id, _rev: "1-a", data: JSON.parse(JSON.stringify(sharedDb.get(id))) }
          : null,
      put: (doc) => {
        sharedDb.set(doc._id, JSON.parse(JSON.stringify(doc.data)));
        return { ok: true, rev: "2-b" };
      },
      remove: (id) => {
        sharedDb.delete(id);
        return { ok: true };
      },
      allDocs: (prefix) =>
        [...sharedDb.entries()]
          .filter(([id]) => id.startsWith(prefix))
          .map(([id, data]) => ({ _id: id, data: JSON.parse(JSON.stringify(data)) })),
    },
  };
}

const sharedDb = new Map();
const hostA = createMockDbHost("device-a", sharedDb);
const hostB = createMockDbHost("device-b", sharedDb);
assert.equal(state.setWidgetEnabled("widget_1", true, hostA), true);
assert.equal(state.setWidgetEnabled("widget_1", true, hostA), true);
assert.deepEqual(state.getEnabledWidgetCodes(hostA), ["widget_1"]);
assert.deepEqual(state.getEnabledWidgetCodes(hostB), []);
assert.equal(state.isWidgetEnabled("widget_1", hostA), true);
assert.equal(state.isWidgetEnabled("widget_1", hostB), false);
state.setWidgetBounds("widget_1", { x: -200, y: 80.4, width: 320, height: 220 }, hostA);
assert.deepEqual(state.getWidgetBounds("widget_1", hostA), {
  x: -200,
  y: 80,
  width: 320,
  height: 220,
});
assert.equal(state.getWidgetBounds("widget_1", hostB), null);
state.setWidgetEnabled("widget_2", true, hostA);
state.clearEnabledWidgets(hostA);
assert.deepEqual(state.getEnabledWidgetCodes(hostA), []);
assert.ok(state.getWidgetBounds("widget_1", hostA));
state.removeWidgetState("widget_1", hostA);
assert.equal(state.getWidgetBounds("widget_1", hostA), null);

// 3. layout 多屏负坐标与边界裁剪
const area = { x: -1440, y: 20, width: 1440, height: 880 };
const first = layout.placeWidget({ width: 300, height: 200 }, area, null);
const second = layout.placeWidget({ width: 300, height: 200 }, area, null, [first]);
assert.ok(first.x >= area.x && first.x + first.width <= area.x + area.width);
assert.ok(first.y >= area.y && first.y + first.height <= area.y + area.height);
assert.notDeepEqual({ x: first.x, y: first.y }, { x: second.x, y: second.y });
// Regression: the CPU, RAM and network widgets used to overlap by all
// but 28 px when launched together. Cover mixed sizes and a second column.
function separate(a, b) {
  return a.x + a.width <= b.x || b.x + b.width <= a.x ||
    a.y + a.height <= b.y || b.y + b.height <= a.y;
}
const placed = [];
for (const [width, height] of [[240,160],[320,156],[220,150],[260,180],[280,180],[240,160]]) {
  const box = layout.placeWidget({width,height}, area, null, placed);
  assert.ok(placed.every(other => separate(other, box)));
  assert.ok(box.x >= area.x && box.y >= area.y);
  assert.ok(box.x + width <= area.x + area.width && box.y + height <= area.y + area.height);
  placed.push(box);
}
assert.equal(placed[0].x + placed[0].width, placed[1].x + placed[1].width);
assert.ok(placed[4].x < placed[0].x);
assert.deepEqual(layout.placeWidget(placed[1], area, null, [placed[0], placed[2]]), placed[1]);
const packed = {x:0, y:0, width:200, height:200};
const upper = {x:0, y:0, width:200, height:100};
assert.equal(layout.placeWidget(upper, packed, null, [upper]).y, 100);
assert.deepEqual(layout.placeWidget(packed, packed, null, [packed]), packed);
const clamped = layout.fitDrag({ width: 300, height: 200 }, area, { x: -5000, y: 5000 }, { x: 0, y: 0 });
assert.equal(clamped.x, -1440);
assert.equal(clamped.y, 700);
const resized = layout.fitResize(
  { x: -300, y: 600, width: 200, height: 180 },
  area,
  { x: -100, y: 780 },
  { x: 500, y: 1200 }
);
assert.equal(resized.width, 300);
assert.equal(resized.height, 300);
const tooSmall = layout.fitResize(
  { x: -500, y: 100, width: 200, height: 180 },
  area,
  { x: -300, y: 280 },
  { x: -490, y: 110 }
);
assert.equal(tooSmall.width, schema.WIDGET_BOUNDS.minWidth);
assert.equal(tooSmall.height, schema.WIDGET_BOUNDS.minHeight);

// 4. commandRules 与 commandConfig
assert.deepEqual(rules.resolveTriggers({ cmds: ["a"], explain: "测试" }, true), {
  triggerByName: false,
  cmds: [],
});
assert.equal(rules.editableTriggers({ features: { cmds: ["x"], explain: "x" }, widget: {} }).length, 0);
assert.match(rules.outputRestriction("html", false, "text", true), /HTML/);
assert.match(rules.getFeatureCode([], true), /^widget_[0-9a-f]{8}$/);
assert.match(rules.getFeatureCode([], false), /^key_[0-9a-f]{8}$/);

const baseHtmlCmd = {
  program: "html",
  cmd: "<div>hello</div>",
  output: "html",
  features: {
    explain: "桌面时钟",
    cmds: ["时钟"],
    platform: ["win32", "linux", "darwin"],
    mainPush: false,
  },
};
assert.equal("widget" in config.createCommandContext(baseHtmlCmd), false);
const widgetPatch = config.applyCommandConfigPatch(baseHtmlCmd, {
  widget: { alwaysOnTop: true, width: 280 },
});
assert.deepEqual(widgetPatch.after.widget, {
  width: 280,
  height: 220,
  alwaysOnTop: true,
  transparent: false,
});
assert.deepEqual(widgetPatch.after.matchRules, []);
assert.throws(
  () => config.applyCommandConfigPatch({ ...baseHtmlCmd, program: "quickcommand" }, { widget: {} }),
  /HTML/
);
assert.throws(
  () => config.applyCommandConfigPatch(widgetPatch.command, { main_push: true }),
  /推送/
);
assert.throws(
  () => config.applyCommandConfigPatch(widgetPatch.command, { match_rules: ["a"] }),
  /匹配规则/
);
assert.throws(
  () => config.applyCommandConfigPatch(widgetPatch.command, { output: "text" }),
  /HTML/
);
const exited = config.applyCommandConfigPatch(widgetPatch.command, { widget: null });
assert.equal(schema.isWidgetCommand(exited.command), false);

// 5. commandStore 启停分流与不调用 setFeature
const storeDb = new Map();
const features = new Map();
const storeHost = createMockDbHost("device-store", storeDb);
global.window = {
  lodashM: { cloneDeep: (x) => JSON.parse(JSON.stringify(x)) },
  dispatchEvent: () => true,
  utools: {
    ...storeHost,
    getFeatures: () => [...features.values()],
    setFeature: (f) => (features.set(f.code, f), true),
    removeFeature: (code) => features.delete(code),
  },
};
global.localStorage = { length: 0, key: () => null, removeItem: () => {} };
const store = require("../plugin/lib/command/store");

const created = store.create({
  program: "html",
  cmd: "<p>widget</p>",
  features: { explain: "测试组件" },
  widget: { width: 260, alwaysOnTop: true },
});
assert.equal(created.errors, undefined);
const widgetCode = created.command.features.code;
assert.match(widgetCode, /^widget_[0-9a-f]{8}$/);
assert.equal(features.has(widgetCode), false);
assert.equal(state.isWidgetEnabled(widgetCode, window.utools), true);
assert.equal(store.list({ enabled: true }).total, 1);
assert.equal(store.list({ enabled: true }).commands[0].widget.alwaysOnTop, true);

store.setEnabled([widgetCode], false);
assert.equal(state.isWidgetEnabled(widgetCode, window.utools), false);
assert.equal(store.list({ enabled: false }).total, 1);

store.setEnabled([widgetCode], true);
assert.equal(state.isWidgetEnabled(widgetCode, window.utools), true);

// 互转：桌面组件 -> 普通 HTML -> 桌面组件
const backToNormal = store.update(widgetCode, {
  ...created.command,
  widget: null,
  features: { ...created.command.features, cmds: ["打开时钟"] },
});
assert.equal(backToNormal.errors, undefined);
assert.equal(schema.isWidgetCommand(backToNormal.command), false);
assert.equal(features.has(widgetCode), true);
assert.equal(state.isWidgetEnabled(widgetCode, window.utools), false);

const backToWidget = store.update(widgetCode, {
  ...backToNormal.command,
  widget: { transparent: true },
});
assert.equal(backToWidget.errors, undefined);
assert.equal(schema.isWidgetCommand(backToWidget.command), true);
assert.equal(features.has(widgetCode), false);
assert.equal(state.isWidgetEnabled(widgetCode, window.utools), true);

// 非 html 不允许创建桌面组件
assert.ok(
  store.create({
    program: "quickcommand",
    cmd: "console.log(1)",
    features: { explain: "非法" },
    widget: {},
  }).errors.length
);

store.remove(widgetCode);
assert.equal(state.isWidgetEnabled(widgetCode, window.utools), false);

// 6. plugin/lib/widget/index.js 窗口管理（模拟 Electron 与 utoolsLite 覆盖）
const ipcRenderer = new EventEmitter();
const sentStates = [];
const windows = [];
let cursor = { x: -400, y: 120 };
ipcRenderer.sendTo = (id, channel, data) => {
  assert.equal(channel, "qc-widget-state");
  if (data.dispose) {
    assert.equal(windows[id - 1].closed, undefined);
    ipcRenderer.emit("qc-widget", { senderId: id }, "disposed");
    return;
  }
  sentStates.push({ id, ...data });
};
const widgetDb = new Map();
const fullHost = {
  ...createMockDbHost("widget-runtime", widgetDb),
  isDarkColors: () => false,
  isDev: () => true,
  getPrimaryDisplay: () => ({ workArea: area }),
  getDisplayNearestPoint: () => ({ workArea: area }),
  getCursorScreenPoint: () => cursor,
  createBrowserWindow(path, options, ready) {
    const win = {
      path,
      options,
      bounds: { x: options.x, y: options.y, width: options.width, height: options.height },
      alwaysOnTop: options.alwaysOnTop,
      webContents: { id: windows.length + 1 },
      ready() {
        const senderId = this.webContents.id;
        ipcRenderer.emit("qc-window-ready" + senderId, {senderId});
      },
      setBounds(box) {
        this.bounds = box;
      },
      setAlwaysOnTop(flag) {
        this.alwaysOnTop = flag;
      },
      showInactive() {
        this.shown = "inactive";
      },
      show() {
        this.shown = "show";
      },
      focus() {
        this.focused = true;
      },
      destroy() {
        this.closed = true;
      },
      isDestroyed() {
        return !!this.closed;
      },
    };
    windows.push(win);
    return win;
  },
};

const readyModule = { exports: {} };
vm.runInNewContext(fs.readFileSync(require.resolve("../plugin/lib/host/windowReady"), "utf8"), {
  module: readyModule,
  require: (id) => id === "electron" ? {ipcRenderer} : require(id),
});
const widgetCtx = {
  setTimeout, clearTimeout,
  require: (id) => {
    if (id === "electron") return { ipcRenderer };
    if (id === "./schema") return schema;
    if (id === "./state") return state;
    if (id === "./layout") return layout;
    if (id === "../host/windowReady") return readyModule.exports;
    throw new Error("unexpected require: " + id);
  },
  process: { platform: "darwin" },
  module: { exports: {} },
  utools: fullHost,
};
vm.runInNewContext(
  fs.readFileSync(require.resolve("../plugin/lib/widget"), "utf8"),
  widgetCtx
);
// 模拟 App.init 将全局 utools 替换为无创窗权限的精简版
const liteCtx = { module: {}, utools: fullHost, window: { lodashM: require("lodash") } };
vm.runInNewContext(
  fs.readFileSync(require.resolve("../plugin/lib/host/utoolsLite"), "utf8"),
  liteCtx
);
widgetCtx.utools = liteCtx.module.exports();
assert.equal(widgetCtx.utools.createBrowserWindow, undefined);

const widgets = widgetCtx.module.exports;
const events = [];
widgets.setHooks({
  onEdit: (code) => events.push(["edit", code]),
  onLocate: (code) => events.push(["locate", code]),
  onDisable: (code) => events.push(["disable", code]),
  onToggleTop: (code, flag) => events.push(["top", code, flag]),
});

const wCmd = {
  program: "html",
  cmd: "<div>v1</div>",
  output: "html",
  features: { code: "widget_demo", explain: "示例", platform: ["darwin"] },
  widget: { width: 300, height: 200, alwaysOnTop: false, transparent: false },
};
widgets.open(wCmd);
assert.equal(windows.length, 1);
ipcRenderer.emit("qc-window-ready1", {senderId: 2});
assert.equal(windows[0].shown, undefined);
// 模拟已经排队的多个 ready 回包，即使解除订阅也会调用同一个回调。
const queuedReady = ipcRenderer.listeners("qc-window-ready1")[0];
windows[0].ready();
queuedReady({ senderId: 1 });
assert.equal(sentStates.length, 1);
windows[0].ready();
assert.equal(sentStates.length, 1);
assert.equal(windows[0].shown, "inactive");
assert.equal(sentStates.at(-1).reload, true);

// 伪造 senderId 应被忽略
ipcRenderer.emit("qc-widget", { senderId: 999 }, "toggle-top");
assert.equal(windows[0].alwaysOnTop, false);

// 切换置顶 -> 原地更新并触发回调，不刷新 HTML
ipcRenderer.emit("qc-widget", { senderId: 1 }, "toggle-top");
assert.equal(windows[0].alwaysOnTop, true);
assert.equal(sentStates.at(-1).reload, false);
assert.deepEqual(events.at(-1), ["top", "widget_demo", true]);

// 拖动落盘
cursor = { x: -500, y: 200 };
ipcRenderer.emit("qc-widget", { senderId: 1 }, "drop", { x: 20, y: 10 });
assert.equal(state.getWidgetBounds("widget_demo", fullHost).x, -520);

// 缩放落盘
cursor = { x: -200, y: 390 };
ipcRenderer.emit("qc-widget", { senderId: 1 }, "resize-start");
cursor = { x: -120, y: 450 };
ipcRenderer.emit("qc-widget", { senderId: 1 }, "resize-end");
assert.equal(state.getWidgetBounds("widget_demo", fullHost).width, 380);
assert.equal(state.getWidgetBounds("widget_demo", fullHost).height, 260);

// 热更新文本（不重建窗口）
widgets.open({ ...wCmd, cmd: "<div>v2</div>", widget: { ...wCmd.widget, alwaysOnTop: true } });
assert.equal(windows.length, 1);
assert.equal(sentStates.at(-1).html, "<div>v2</div>");
assert.equal(sentStates.at(-1).reload, true);

// 修改 transparent -> 原位重建窗口并保留位置
const prevBounds = { ...windows[0].bounds };
widgets.open({ ...wCmd, cmd: "<div>v2</div>", widget: { ...wCmd.widget, transparent: true } });
assert.equal(windows[0].closed, true);
assert.equal(windows.length, 2);
assert.equal(windows[1].options.transparent, true);
assert.equal(windows[1].options.x, prevBounds.x);
windows[1].ready();

// 暗黑模式推送不重载 HTML
widgets.setDark(true);
assert.equal(sentStates.at(-1).dark, true);
assert.equal(sentStates.at(-1).reload, false);

// 平台不支持不创建/关闭窗口
widgets.sync(
  { widget_demo: { ...wCmd, features: { ...wCmd.features, platform: ["win32"] } } },
  ["widget_demo"]
);
assert.equal(windows[1].closed, true);

// 预览窗口隔离（不写坐标、disable 不触发 onDisable）
widgets.open(wCmd, { preview: true, focus: true });
assert.equal(windows.length, 3);
windows[2].ready();
assert.equal(windows[2].shown, "show");
assert.equal(windows[2].focused, true);
ipcRenderer.emit("qc-widget", { senderId: 3 }, "disable");
assert.equal(windows[2].closed, true);
assert.equal(events.some(([t]) => t === "disable"), false);

// 正式组件 edit / locate / disable 回调（且重开时保留本机缩放后的宽高）
widgets.open(wCmd);
assert.equal(windows[3].options.width, 380);
assert.equal(windows[3].options.height, 260);
windows[3].ready();
ipcRenderer.emit("qc-widget", { senderId: 4 }, "edit");
ipcRenderer.emit("qc-widget", { senderId: 4 }, "locate");
ipcRenderer.emit("qc-widget", { senderId: 4 }, "disable");
assert.equal(windows[3].closed, true);
assert.deepEqual(events.slice(-3), [
  ["edit", "widget_demo"],
  ["locate", "widget_demo"],
  ["disable", "widget_demo"],
]);

// Reserve saved geometry even when the saved widget is last to launch.
const commands = Object.fromEntries(["fresh","another","saved"].map(code => [
  code, {...wCmd, features: {...wCmd.features, code}}
]));
state.setWidgetBounds("saved", first, fullHost);
widgets.sync(commands, Object.keys(commands));
const batch = windows.slice(-3);
assert.deepEqual({...batch[0].bounds}, first);
batch.reverse().forEach(win => win.ready());
assert.ok(batch.every((w,i) => w.shown && batch.slice(i+1).every(v => separate(w.bounds,v.bounds))));
assert.equal(state.getWidgetBounds("fresh",fullHost),null);
assert.deepEqual(state.getWidgetBounds("saved",fullHost),first);
widgets.closeAll();

console.log("桌面组件 schema、本机状态隔离、布局、规则配置与窗口管理测试通过");

// 7. 公共模块：userData / quickcommandProfile / runCode
const { createUserData } = require("../plugin/lib/quickcommand/userData");
const {
  WIDGET_BLOCKED_APIS,
  bindPageSpawn,
  widgetComposer,
  omitQuickcommandApis,
} = require("../plugin/lib/quickcommand/profile");
const { runCode } = require("../plugin/lib/run/runCodeFile");

const udDb = new Map();
const udA = createUserData(createMockDbHost("dev-a", udDb));
const udB = createUserData(createMockDbHost("dev-b", udDb));
assert.equal(udA.put("global-v", "k1", false), true);
assert.equal(udA.get("k1"), "global-v");
assert.equal(udB.get("k1"), "global-v");
assert.equal(udA.put("local-a", "k1", true), true);
assert.equal(udA.get("k1"), "local-a");
assert.equal(udB.get("k1"), "global-v");
assert.equal(udA.all().find((x) => x.id === "k1").isNative, true);
assert.equal(udB.all().find((x) => x.id === "k1").isNative, false);
assert.equal(udA.del("k1"), true);
assert.equal(udA.get("k1"), undefined);

const fullQc = {
  runCode: () => {},
  loadRemoteScript: () => {},
  userData: udA,
  showSystemInputBox: () => {},
  showMessageBox: () => {},
  showInputBox: () => {},
  showSelectList: () => {},
  sleep: () => {},
  enterData: {},
  payload: "x",
};
const realLodashMini = require("../plugin/lib/shared/lodashMini");
const widgetQc = omitQuickcommandApis(
  fullQc,
  WIDGET_BLOCKED_APIS,
  realLodashMini.cloneDeep
);
assert.equal(widgetQc.sleep, undefined);
assert.equal(widgetQc.showInputBox, undefined);
assert.equal(widgetQc.showSelectList, undefined);
assert.equal(widgetQc.enterData, undefined);
assert.equal(widgetQc.payload, undefined);
assert.equal(typeof widgetQc.runCode, "function");
assert.equal(typeof widgetQc.loadRemoteScript, "function");
assert.equal(typeof widgetQc.showSystemInputBox, "function");
assert.equal(typeof widgetQc.showMessageBox, "function");
assert.deepEqual(widgetQc.userData, udA);

(async () => {
  const opts = { language: "javascript", args: ["ok"] };
  const out = await runCode("console.log(process.argv[2])", opts);
  assert.equal(out.trim(), "ok");
  assert.equal(opts.scriptCode, undefined);
  await assert.rejects(() => runCode("x", { language: "nope" }), /不支持的语言/);
  await assert.rejects(() => runCode("x", { language: "javascript", args: "bad" }), /Array/);
  if (process.platform !== "win32") {
    const literalArg = "a'b \"$HOME\" $(echo expanded) 中文";
    const literalOut = await runCode("console.log(process.argv[2])", {
      language: "javascript", args: [literalArg],
    });
    assert.equal(literalOut.trim(), literalArg);
    const shellOut = await runCode("a=hello\r\necho \"$a\"\necho world", {
      language: "shell",
      scriptCode: "utf-8",
    });
    assert.equal(shellOut.trim(), "hello\nworld");

    // 停止单次调用后，其他脚本仍能正常执行。
    const controller = new AbortController();
    const shellOptions = { language: "shell", signal: controller.signal };
    const running = runCode("sleep 5", shellOptions);
    setTimeout(() => controller.abort(), 100);
    await assert.rejects(running, { name: "AbortError" });
    await assert.rejects(runCode("echo skipped", shellOptions), { name: "AbortError" });

    // 并发执行多个同语言脚本互不覆盖临时文件，且多字节中文输出无乱码
    const parallel = await Promise.all([
      runCode("sleep 0.08\necho '组件一中文输出'", { language: "shell", scriptCode: "utf-8" }),
      runCode("sleep 0.05\necho '组件二中文输出'", { language: "shell", scriptCode: "utf-8" }),
    ]);
    assert.deepEqual(
      parallel.map((s) => s.trim()),
      ["组件一中文输出", "组件二中文输出"]
    );
  }

  // 常驻任务按块解码，stderr 与退出状态独立。回调异常不能中断资源清理。
  const { spawn } = require("../plugin/lib/run/runCodeFile");
  const { createWidgetSession } = require("../plugin/lib/widget/session");
  const api = { runCode, spawn };
  const errors = [];
  const first = createWidgetSession(api, { code: "first" }, msg => errors.push(msg));
  const second = createWidgetSession(api, { code: "second" });
  const output = [], stderr = [], exits = [];
  const task = first.quickcommand.spawn(`
    const data = Buffer.from(process.argv[2]);
    process.stdout.write(data.subarray(0, 1));
    setTimeout(() => {
      process.stdout.write(data.subarray(1));
      process.stderr.write("warning");
      process.exitCode = 7;
    }, 40);
  `, {
    language: "javascript",
    args: ["中文输出"],
    onData: text => output.push(text),
    onError: text => stderr.push(text),
    onExit(code, signal) {
      exits.push({ code, signal });
      throw new Error("测试回调异常");
    },
  });
  assert.ok(task.pid > 0);
  assert.deepEqual(await task.exited, { code: 7, signal: null });
  assert.deepEqual(exits, [await task.kill()]);
  assert.equal(output.join(""), "中文输出");
  assert.equal(stderr.join(""), "warning");
  assert.match(errors.join(""), /测试回调异常/);
  assert.throws(() => spawn("x", { language: "nope" }), /不支持/);
  assert.throws(() => spawn("x", { runInTerminal: true }), /外部终端/);

  if (process.platform !== "win32") {
    // 收到首块输出时子进程仍在运行，刷新页面要同时回收子孙进程和一次性脚本。
    let ready;
    const started = new Promise(resolve => { ready = resolve; });
    let stale = false;
    const monitor = first.quickcommand.spawn('sleep 10 & echo "$!"; wait', {
      language: "shell",
      onData: text => ready(Number(text.trim())),
      onExit: () => { stale = true; },
    });
    const pending = first.quickcommand.runCode("sleep 10", { language: "shell" });
    const childPid = await started;
    const { isProcessAlive } = require("../plugin/lib/run/processKill");
    assert.ok(isProcessAlive(childPid));
    const survivor = second.quickcommand.spawn("sleep 10");
    try {
      await first.dispose();
      await assert.rejects(pending, /卸载/);
      await monitor.exited;
      assert.equal(stale, false);
      assert.equal(isProcessAlive(monitor.pid), false);
      for (let i = 0; i < 30 && isProcessAlive(childPid); i++)
        await new Promise(resolve => setTimeout(resolve, 10));
      assert.equal(isProcessAlive(childPid), false);
      assert.ok(isProcessAlive(survivor.pid));
      assert.throws(() => first.quickcommand.spawn("echo stale"), /卸载/);
      await assert.rejects(first.quickcommand.runCode("echo stale"), /卸载/);
      assert.equal(survivor.kill(), survivor.kill());
      await survivor.exited;
      assert.equal(isProcessAlive(survivor.pid), false);
      // 后台进程忽略 TERM 并关闭管道后，shell 会先触发 close。
      let notify;
      const background = new Promise(resolve => { notify = resolve; });
      const detachedOutput = second.quickcommand.spawn(
        "trap '' TERM; sleep 12 </dev/null >/dev/null 2>&1 & echo $!; trap - TERM; wait",
        { onData: text => notify(Number(text.trim())) }
      );
      const backgroundPid = await background;
      assert.ok(isProcessAlive(backgroundPid));
      try {
        await detachedOutput.kill();
        for (let i = 0; i < 50 && isProcessAlive(backgroundPid); i++)
          await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(isProcessAlive(backgroundPid), false);
      } finally {
        if (isProcessAlive(backgroundPid)) process.kill(backgroundPid, "SIGKILL");
      }
      const controller = new AbortController();
      const aborted = second.quickcommand.spawn("sleep 10", { signal: controller.signal });
      controller.abort();
      await aborted.exited;
      assert.equal(isProcessAlive(aborted.pid), false);
    } finally {
      await second.dispose();
    }
  }
  await Promise.all([first.dispose(), second.dispose()]);
  console.log("spawn 流式解码、主动停止、组件进程回收与隔离测试通过");

  // getQuickcommandTempFile 优先使用 utools.getPluginTempPath，缺失或异常时回退 os.tmpdir()
  const os = require("node:os");
  const path = require("node:path");
  if (process.platform !== "win32") {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qc-env-"));
    const profileKey = "cfg_device-store_profile";
    const saved = storeDb.get(profileKey);
    try {
      fs.symlinkSync(process.execPath, path.join(dir, "node"));
      storeDb.set(profileKey, {envPath: " " + dir + " ", alias: "export QC_ENV_TEST=custom"});
      const actual = await runCode("console.log(JSON.stringify([process.env.PATH,process.env.QC_ENV_TEST,process.versions.node]))", {language:"javascript"});
      assert.deepEqual(JSON.parse(actual),[dir,"custom",process.versions.node]);
      assert.equal(require("../plugin/lib/mcp/interpreters").describe(window.utools).interpreters.javascript.onPath,true);
    } finally {
      if (saved) storeDb.set(profileKey,saved);
      else storeDb.delete(profileKey);
      fs.unlinkSync(path.join(dir,"node"));
      fs.rmdirSync(dir);
    }
  }
  const { getQuickcommandTempFile } = require("../plugin/lib/files/paths");
  const origUtools = global.window.utools;
  const customTmp = path.join(os.tmpdir(), "qc-plugin-temp-test");
  try {
    global.window.utools = { getPluginTempPath: () => customTmp };
    const f1 = getQuickcommandTempFile("sh");
    assert.ok(f1.startsWith(customTmp + path.sep));
    const f2 = getQuickcommandTempFile("sh");
    assert.notEqual(f1, f2);
    assert.equal(getQuickcommandTempFile("", "noext"), path.join(customTmp, "noext"));

    global.window.utools = {
      getPluginTempPath: () => {
        throw new Error("unsupported");
      },
    };
    const fallback = getQuickcommandTempFile("sh", "fb");
    assert.equal(fallback, path.join(os.tmpdir(), "quickcommandTempDir", "fb.sh"));

    global.window.utools = {};
    const legacy = getQuickcommandTempFile("sh", "lg");
    assert.equal(legacy, path.join(os.tmpdir(), "quickcommandTempDir", "lg.sh"));
  } finally {
    global.window.utools = origUtools;
    fs.rmSync(customTmp, { recursive: true, force: true });
  }
  console.log("userData、quickcommandProfile、runCode 与临时目录兼容测试通过");

  // 8. 校验桌面组件内置日志面板与离屏沙箱异步等待
  const widgetHtml = fs.readFileSync(require.resolve("../plugin/lib/widget/index.html"), "utf8");
  const widgetPreload = fs.readFileSync(require.resolve("../plugin/lib/widget/preload.js"), "utf8");
  assert.match(widgetHtml, /id="log-panel"/);
  assert.match(widgetHtml, /id="error-dot"/);
  assert.match(widgetPreload, /unhandledrejection/);
  assert.match(widgetPreload, /log-copy/);

  const runnerSrc = fs
    .readFileSync(require.resolve("../src/js/htmlSandboxRunner.js"), "utf8")
    .replace(/import\s*\{[\s\S]*?\}\s*from\s*["'][^"']+["'];?/, "")
    .replace("export async function runHtmlHeadless", "async function runHtmlHeadless");
  const listeners = new Map();
  let removed = false;
  let pageSignal, stopped = false;
  const fakeWin = {
    document: {
      body: {
        innerText: "内存 65%",
        appendChild() {
          fakeWin.quickcommand.spawn("monitor");
          fakeWin.quickcommand.runCode("demo").then((v) => fakeWin.console.log(v));
          listeners.get("load")?.();
        },
      },
      createElement: () => ({ textContent: "" }),
    },
    addEventListener(name, fn) {
      listeners.set(name, fn);
    },
  };
  const fakeDoc = {
    body: { appendChild() {} },
    createElement: () => ({
      style: {},
      contentWindow: fakeWin,
      contentDocument: fakeWin.document,
      setAttribute() {},
      addEventListener(name, fn) {
        listeners.set(name, fn);
      },
      remove() {
        removed = true;
      },
    }),
  };
  const runnerCtx = {
    document: fakeDoc,
    AbortController, AbortSignal,
    window: {
      lodashM: { cloneDeep: (v) => ({ ...v }) },
      utools: {},
      quickcomposer: { system: { os: require("../plugin/lib/quickcomposer/system/os") }, file: {} },
      quickcommand: {
        spawn: () => ({
          exited: new Promise(() => {}),
          kill() { stopped = true; },
        }),
        runCode: (code, options) => {
          pageSignal = options.signal;
          return new Promise((resolve) => setTimeout(() => resolve("async-ok"), 220));
        },
      },
    },
    WIDGET_BLOCKED_APIS,
    bindPageSpawn,
    widgetComposer,
    omitQuickcommandApis,
    setTimeout,
    clearTimeout,
    Promise,
    Date,
    Math,
  };
  vm.runInNewContext(`${runnerSrc}\nthis.run = runHtmlHeadless;`, runnerCtx);
  const captured = [];
  await runnerCtx.run("<div>demo</div>", {
    isWidget: true,
    settleMs: 50,
    timeout: 2000,
    logger: {
      log: (...a) => captured.push(["log", ...a]),
      error: (...a) => captured.push(["error", ...a]),
    },
  });
  assert.equal(removed, true);
  assert.ok(stopped && pageSignal.aborted);
  assert.equal(fakeWin.quickcomposer.file, undefined);
  assert.equal(fakeWin.quickcomposer.system.os.memory("totalmem"), os.totalmem());
  assert.ok(fakeWin.quickcomposer.system.os.cpus()[0].times);
  assert.deepEqual(captured, [["log", "async-ok"]]);
  console.log("桌面组件内置日志面板与离屏沙箱异步等待测试通过");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
