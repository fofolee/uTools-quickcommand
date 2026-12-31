// Run separately from runLogCenter.test.js so these cases use the real SES runtime.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const nativeRequire = createRequire(require.resolve("../plugin/main.js"));
nativeRequire("ses");
const { createRunManager } = require("../plugin/lib/run");
const { runSandboxCode } = require("../plugin/lib/run/sandboxRunner");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fixture({ muted, save = () => {}, api = {} } = {}) {
  const manager = createRunManager({ logStore: { save } });
  if (muted) manager.setDisabledLogCodes(["legacy"]);
  const ctx = manager.startRun({ code: "legacy", autoFinishOnIdle: true });
  const output = [];
  const run = (code, awaitResult = false) =>
    runSandboxCode({
      code,
      awaitResult,
      runContext: ctx,
      baseQuickcommand: api,
      sandboxBase: {
        require: nativeRequire,
        child_process: require("child_process"),
        utools: { isWindows: () => false, copyText() {} },
        payload: { id: 42 },
        MatchedFiles: [{ path: "/tmp/a" }],
        WindowInfo: { id: 10 },
      },
      callback: (out, err) => output.push(String(out || err)),
    });
  return { manager, ctx, output, run };
}

test("expression substitution stays synchronous", () => {
  for (const [expr, value] of [
    ["2+3", 5],
    ["payload.id", 42],
    ["MatchedFiles[0].path", "/tmp/a"],
    ["WindowInfo.id", 10],
  ]) {
    assert.equal(fixture().run(expr, true), value);
  }
});

for (const muted of [true, false]) {
  test(
    "nested dialogs and delayed native callbacks, muted=" + muted,
    async () => {
      const f = fixture({
        muted,
        api: {
          showTextArea: async () => "one\ntwo",
          showInputBox: async () => {
            await delay(30);
            return ["demo", "d"];
          },
        },
      });
      f.run(require("../src/json/default_VSSnippet.json").cmd);
      await delay(80);
      assert.match(f.output[0], /demo/);
      const late = fixture({ muted });
      late.run(
        'require("fs").stat(".", () => setTimeout(() => console.log("late"), 20))'
      );
      await delay(100);
      assert.deepEqual(late.output, ["late"]);
      assert.equal(late.ctx.getDetail().logs.at(-1).text, "late");
      assert.equal(late.ctx.isFinished, true);
    }
  );
}

test("original shell command captures output and remains stoppable", async () => {
  const code = require("../src/json/default_shellRunner.json").cmd;
  for (const stop of [false, true]) {
    const f = fixture({ api: { showWaitButton() {} } });
    const cmd =
      process.platform === "win32"
        ? "ping -n 2 127.0.0.1 >nul && echo OK"
        : "sleep 0.2; echo OK";
    f.run(code.replace("{{subinput}}", cmd));
    await delay(50);
    assert.equal(f.ctx.isFinished, false);
    if (stop) assert.ok(f.manager.stopRun(f.ctx.runId));
    await delay(process.platform === "win32" ? 1600 : 400);
    assert.equal(f.ctx.status, stop ? "aborted" : "success");
    assert.equal(f.output.join("").trim(), stop ? "" : "OK");
  }
});

test("unwritable log store cannot suppress finish", () => {
  const f = fixture({
    save() {
      throw Error("unwritable");
    },
  });
  let finished = false;
  f.manager.subscribe((e) => {
    if (e.type === "finish") finished = true;
  });
  f.ctx.finish();
  assert.ok(finished);
});

test("background completion waits for timers, including work chained by a callback", async () => {
  const f = fixture();
  await f.run(
    'setTimeout(() => setTimeout(() => console.log("done"), 20), 10);',
    true
  );
  f.ctx.finishWhenIdle();
  assert.equal(f.ctx.status, "running");
  await delay(100);
  assert.deepEqual(f.output, ["done"]);
  assert.equal(f.ctx.status, "success");
});

test("a late callback can resume the same run, but cannot undo a stop", async () => {
  const saved = new Map();
  const f = fixture({ save: (detail) => saved.set(detail.runId, detail) });
  const callback = f.run(
    '() => { console.log("late"); setTimeout(() => console.log("after"), 100); }',
    true
  );
  await delay(10);
  assert.equal(f.ctx.status, "success");
  callback();
  assert.equal(f.manager.getActiveRun(f.ctx.runId), f.ctx);
  assert.ok(f.manager.stopRun(f.ctx.runId));
  callback();
  await delay(150);
  assert.deepEqual(f.output, ["late"]);
  assert.equal(saved.size, 1);
  assert.equal(saved.get(f.ctx.runId).status, "aborted");
  assert.equal(f.manager.getActiveRun(f.ctx.runId), null);
});

test("late child launched by a native callback is allowed to finish", async () => {
  const f = fixture();
  f.run(
    'require("fs").stat(".", () => require("node:child_process").exec("echo hello", (e, out) => console.log(e ? "failed" : out.trim())))'
  );
  for (let i = 0; i < 100 && !f.output.length; i++) await delay(20);
  assert.deepEqual(f.output, ["hello"]);
});

test("HTML documents finish at load and may start more tracked work", async () => {
  const manager = createRunManager({ logStore: { save() {} } });
  const ctx = manager.startRun({ program: "html", autoFinishOnIdle: false });
  ctx.finishWhenIdle();
  await delay(0);
  assert.equal(ctx.status, "success");
  await ctx.trackPromise(delay(10));
  await delay(0);
  assert.equal(ctx.status, "success");
});

test("cancelling sleep prevents the continuation, including console-free work", async () => {
  const f = fixture();
  const effects = [];
  runSandboxCode({
    code: "(async () => { await quickcommand.asyncSleep(500); effect(); })()",
    runContext: f.ctx,
    sandboxBase: { effect: () => effects.push("called") },
    baseQuickcommand: {},
  });
  assert.ok(f.manager.stopRun(f.ctx.runId));
  await delay(25);
  assert.deepEqual(effects, []);
  assert.equal(f.ctx.status, "aborted");
});

test("independent Node timers and cancellation cannot affect concurrent commands", async () => {
  const a = fixture(),
    b = fixture(),
    c = fixture();
  a.run('require("node:timers").setTimeout(()=>console.log("A"),50)');
  b.run('require("timers/promises").setTimeout(50).then(()=>console.log("B"))');
  c.run('require("timers").promises.setTimeout(50).then(()=>console.log("C"))');
  await delay(10);
  assert.ok(a.manager.stopRun(a.ctx.runId));
  assert.ok(b.manager.stopRun(b.ctx.runId));
  await delay(100);
  assert.deepEqual(a.output, []);
  assert.deepEqual(b.output, []);
  assert.deepEqual(c.output, ["C"]);
});

test("callback after a script exception retains historical timer behavior", async () => {
  const f = fixture();
  f.run('setTimeout(()=>console.log("still called"),25);throw Error("bad")');
  await delay(80);
  assert.equal(f.ctx.status, "error");
  assert.equal(f.output.at(-1), "still called");
});

test("silent processes are tracked through direct, promisified and nested module calls", async () => {
  const cp = require("node:child_process");
  const cmd =
    process.platform === "win32" ? "ping -n 6 127.0.0.1 >nul" : "sleep 5";
  const invoke = () => cp.exec(cmd);
  for (const code of [
    'require("child_process").exec(cmd)',
    'require("util").promisify(require("child_process").exec)(cmd)',
    "invoke()",
  ]) {
    const f = fixture();
    runSandboxCode({
      code,
      runContext: f.ctx,
      baseQuickcommand: {},
      sandboxBase: { require: nativeRequire, child_process: cp, cmd, invoke },
    });
    await delay(50);
    const [pid] = f.ctx.activePids;
    assert.ok(pid);
    assert.equal(
      f.ctx.getDetail().logs.filter((e) => e.text.includes(String(pid))).length,
      1
    );
    assert.ok(f.manager.stopRun(f.ctx.runId));
    for (let i = 0; i < 100; i++) {
      try {
        process.kill(pid, 0);
      } catch {
        break;
      }
      await delay(25);
    }
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
    assert.equal(f.ctx.status, "aborted");
  }
});

test("late output is coalesced, filtered and counted once, with no resurrection", async (t) => {
  const fs = require("node:fs");
  const dir = fs.mkdtempSync(
    require("node:path").join(require("node:os").tmpdir(), "qc-log-life-")
  );
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = require("../plugin/lib/run").createLogStore({
    getDir: () => dir,
    maxRecords: 2,
  });
  let writes = 0;
  const m = createRunManager({
    logStore: {
      ...store,
      save(...args) {
        writes++;
        return store.save(...args);
      },
    },
  });
  function start(code) {
    const ctx = m.startRun({ code, autoFinishOnIdle: true });
    ctx.finish();
    return ctx;
  }
  const late = async (ctx) => {
    ctx.resume();
    ctx.appendLog({ level: "log", text: "late" });
    await Promise.resolve();
  };
  const a = start("a");
  for (let i = 0; i < 20; i++) await late(a);
  assert.equal(m.getRunDetail(a.runId).logs.length, 20);
  assert.equal(writes, 1);
  a.resume();
  assert.equal(m.listRuns({ status: "success" }).length, 0);
  assert.equal(m.getStats().total, 1);
  assert.equal(m.getStats().byStatus.running, 1);
  await delay(5);
  assert.ok(m.deleteRun(a.runId));
  await late(a);
  m.flush();
  assert.equal(m.getRunDetail(a.runId), null);
  const b = start("b");
  m.clearRuns({ code: "b" });
  await late(b);
  m.flush();
  assert.equal(m.listRuns().length, 0);
  const c = start("c");
  await delay(5);
  start("d");
  await delay(5);
  start("e");
  await late(c);
  m.flush();
  assert.equal(m.getRunDetail(c.runId), null);
  const muted = m.startRun({ code: "mute" });
  m.setDisabledLogCodes(["mute"]);
  m.setDisabledLogCodes([]);
  muted.finish();
  await late(muted);
  m.flush();
  assert.equal(m.getRunDetail(muted.runId), null);
});

test("MCP waits for tracked work, honours timeout and agrees with log status", async () => {
  const fs = require("node:fs");
  const src = fs
    .readFileSync(require.resolve("../src/js/mcpBridge.js"), "utf8")
    .replace(/^import .*$/gm, "")
    .replaceAll("export ", "");
  const details = [],
    effects = [];
  const manager = createRunManager({
    logStore: { save: (d) => details.push(d) },
  });
  const host = {
    qcRunManager: manager,
    evalCodeInSandbox: (code, addVars, { runContext }) =>
      runSandboxCode({
        code,
        addVars,
        runContext,
        sandboxBase: { effect: () => effects.push(1) },
        baseQuickcommand: {},
        awaitResult: true,
      }),
  };
  const bridge = new Function(
    "window",
    "passwordContext",
    "history",
    "checkHtml",
    "iconBridge",
    src + ";return createMcpBridge({})"
  )(host, () => ({}));
  const run = (cmd, timeout = 1000) =>
    bridge.runCommand(
      { features: { code: "test" }, program: "quickcommand", cmd },
      "",
      timeout
    );
  const ok = await run('setTimeout(()=>console.log("ok"),25)');
  assert.deepEqual(ok.output, ["ok"]);
  const expired = await run("setTimeout(()=>effect(),90)", 20);
  assert.equal(expired.ok, false);
  await delay(120);
  assert.deepEqual(effects, []);
  assert.equal(details.at(-1).status, "timeout");
  assert.equal((await run('console.error("bad")')).ok, false);
  assert.equal(details.at(-1).status, "error");
});

const processTimers = nativeRequire("./lib/quickcommand/timers");

test("sandbox shares PID timers, supports cross-cancel and isolates child logs", async () => {
  const f = fixture({ api: processTimers });
  const id = f.run(`
    const a = quickcommand.setTimeout(() => console.log("cancelled"), 300);
    clearTimeout(a);
    const b = setTimeout(() => console.log("cancelled"), 300);
    quickcommand.clearTimeout(b);
    setTimeout(async value => {
      await quickcommand.asyncSleep(20);
      console.log(value);
    }, 30, "done")
  `, true);
  assert.ok(Number.isInteger(id) && id > 1);
  process.kill(id, 0);
  await f.ctx.waitForIdle();
  assert.deepEqual(f.output, ["done"]);
  assert.deepEqual(f.ctx.getDetail().logs.map(l => l.text), ["done"]);
  assert.equal(f.ctx.status, "success");
});

test("stop clears PID timers without killing another run or losing callback errors", async () => {
  const a = fixture({ api: processTimers }), b = fixture({ api: processTimers });
  const id = a.run('setTimeout(() => console.log("late"), 2000)', true);
  b.run(`clearTimeout(${id}); quickcommand.setTimeout(async () => {throw Error("timer error")}, 40)`);
  process.kill(id, 0);
  assert.ok(a.manager.stopRun(a.ctx.runId));
  await delay(100);
  assert.throws(() => process.kill(id, 0), { code: "ESRCH" });
  assert.equal(a.ctx.status, "aborted");
  assert.deepEqual(a.output, []);
  await assert.rejects(b.ctx.waitForIdle(), /timer error/);
  assert.equal(b.ctx.status, "error");
});

test("finishing a log cannot cancel a command, even while sleeping", async () => {
  const f = fixture({ api: processTimers });
  f.run(`
    setTimeout(() => console.log('timer'), 35);
    quickcommand.asyncSleep(80).then(() => console.log('sleep'));
    void 0;
  `);
  f.ctx.finish();
  assert.equal(f.ctx.status, "success");
  assert.equal(f.ctx.signal.aborted, false);
  await delay(220);
  assert.deepEqual(f.output, ["timer", "sleep"]);
  assert.equal(f.ctx.status, "success");
  assert.equal(f.ctx.getDetail().logs.length, 2);
});

test("silent native work delays only its own log, never the caller", async () => {
  const a = fixture(), b = fixture();
  const server = require("net").createServer((socket) => socket.end());
  try {
    const watcher = a.run('require("fs").watch(".")', true);
    try {
      server.listen(0, "127.0.0.1");
      b.run('require("fs").stat(".", () => {}); void 0');
      await a.ctx.waitForIdle();
      await delay(120);
      assert.equal(b.ctx.status, "success");
      assert.equal(a.ctx.status, "running");
    } finally {
      watcher.close();
    }
    await delay(120);
    assert.equal(a.ctx.status, "success");
  } finally {
    server.close();
  }
});

test("stop only signals the progress bar belonging to that run", async () => {
  const signals = [];
  const api = { showProcessBar: async (_, signal) => signals.push(signal) };
  const a = fixture({ api }), b = fixture({ api });
  for (const f of [a, b]) f.run("quickcommand.showProcessBar({}); setTimeout(() => {}, 100)");
  a.manager.stopRun(a.ctx.runId);
  assert.equal(signals[0].aborted, true);
  assert.equal(signals[1].aborted, false);
  await delay(160);
  assert.equal(b.ctx.status, "success");
  assert.equal(signals[1].aborted, false);
});

test("quickcommand.spawn 跟随脚本运行上下文终止", async () => {
  const { spawn } = require("../plugin/lib/run/runCodeFile");
  const { isProcessAlive } = require("../plugin/lib/run/processKill");
  const f = fixture({ api: { spawn } });
  f.run('quickcommand.spawn("setTimeout(() => {}, 8000)", { language: "javascript" }); void 0');
  await delay(50);
  const [pid] = f.ctx.activePids;
  assert.ok(isProcessAlive(pid));
  assert.ok(f.manager.stopRun(f.ctx.runId));
  await f.ctx.drainTasks();
  assert.equal(isProcessAlive(pid), false);
});

test("shell 先退出后，脚本停止仍能回收持有输出管道的子进程", {
  skip: process.platform === "win32",
}, async () => {
  const { spawn } = require("../plugin/lib/run/runCodeFile");
  const { isProcessAlive } = require("../plugin/lib/run/processKill");
  const f = fixture({ api: { spawn } });
  f.run(`quickcommand.spawn('sleep 6 & echo "$!"', {
    onData: text => console.log(text.trim())
  }); void 0`);
  for (let i = 0; !f.output.length && i < 100; i++) await delay(10);
  const pid = Number(f.output[0]);
  assert.ok(isProcessAlive(pid));
  try {
    await delay(100);
    f.manager.stopRun(f.ctx.runId);
    for (let i = 0; i < 50 && isProcessAlive(pid); i++) await delay(10);
    assert.equal(isProcessAlive(pid), false);
  } finally {
    if (isProcessAlive(pid)) process.kill(pid, "SIGKILL");
    await f.ctx.drainTasks();
  }
});

test("停止编排会取消 HTTP 连接和延时，不影响其它运行", async () => {
  const http = require("node:http");
  const { once } = require("node:events");
  const server = http.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = "http://127.0.0.1:" + server.address().port;
  const axios = nativeRequire("axios");
  try {
    const { ctx } = fixture();
    const incoming = once(server, "request");
    const task = runSandboxCode({
      code: 'Promise.all([axios.request({url, proxy:false}), quickcommand.asyncSleep(60000)])',
      sandboxBase: { axios, url: address },
      baseQuickcommand: {}, runContext: ctx, awaitResult: true,
    });
    const [request] = await incoming;
    const closed = once(request.socket, "close", { signal: AbortSignal.timeout(2000) });
    ctx.abort();
    await assert.rejects(task);
    await closed;
    assert.equal(ctx.status, "aborted");
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("uBrowser 停止后不会继续派发点击", async () => {
  const { createBrowser } = require("../plugin/lib/run/ubrowser");
  const stop = new AbortController();
  const actions = [];
  const api = { get ubrowser() {
    return {
      goto() { actions.push("goto"); return this; },
      wait() { actions.push("wait"); return this; },
      click() { actions.push("click"); return this; },
      async run() { return [{ id: 37 }]; },
    };
  }};
  const task = createBrowser(api, stop.signal).goto("about:blank").wait(100).click("#go").run();
  await Promise.resolve();
  stop.abort();
  await assert.rejects(task);
  assert.ok(!actions.includes("click"));
});

test("uBrowser 代理支持原型链方法", async () => {
  const { createBrowser } = require("../plugin/lib/run/ubrowser");
  const stop = new AbortController();
  const actions = [];
  class FakeUBrowser {
    goto(url) { actions.push(["goto", url]); return this; }
    wait(sel) { actions.push(["wait", sel]); return this; }
    click(sel) { actions.push(["click", sel]); return this; }
    async run() { return [{ id: 12 }]; }
  }
  const api = { get ubrowser() { return new FakeUBrowser(); } };
  assert.deepEqual(Object.keys(api.ubrowser), []);
  await createBrowser(api, stop.signal).goto("https://example.com").wait("#btn").click("#btn").run();
  assert.deepEqual(actions, [
    ["goto", "https://example.com"],
    ["wait", "#btn"],
    ["click", "#btn"],
  ]);
});

test("uBrowser 工厂对象（仅 goto 入口）整链回退不报 wait is not a function", async () => {
  const { createBrowser } = require("../plugin/lib/run/ubrowser");
  const stop = new AbortController();
  const actions = [];
  const api = {
    ubrowser: {
      goto(url) {
        actions.push(["goto", url]);
        const builder = {
          wait(sel) { actions.push(["wait", sel]); return builder; },
          click(sel) { actions.push(["click", sel]); return builder; },
          async run() { return [{ id: 99 }]; },
        };
        return builder;
      },
    },
  };
  await createBrowser(api, stop.signal)
    .goto("https://example.com")
    .wait("#btn")
    .click("#btn")
    .run();
  assert.deepEqual(actions, [
    ["goto", "https://example.com"],
    ["wait", "#btn"],
    ["click", "#btn"],
  ]);
});
