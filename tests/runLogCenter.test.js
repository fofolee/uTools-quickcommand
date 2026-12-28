/**
 * 统一路径工具、运行日志底座、沙箱错误隔离与终止机制测试
 * 运行：node tests/runLogCenter.test.js
 */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const childProcess = require("child_process");

const {
  resolveLocalDataDir,
  getQuickcommandDataDir,
  getQuickcommandFolderFile,
} = require("../plugin/lib/getQuickcommandFile");
const { createRunContext, createLogStore, createRunManager } = require("../plugin/lib/run");
const { runSandboxCode } = require("../plugin/lib/run/sandboxRunner");
const { runCodeFile } = require("../plugin/lib/runCodeFile");

// 提供最小化的 SES Compartment 替身以便在纯 Node 环境验证沙箱编排与隔离逻辑
const vm = require("vm");
if (typeof globalThis.Compartment !== "function") {
  globalThis.Compartment = class MockCompartment {
    constructor(endowments = {}) {
      this.ctx = vm.createContext(endowments);
    }
    evaluate(code) {
      return vm.runInContext(code, this.ctx);
    }
  };
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function testPathHelpers() {
  const localDir = makeTempDir("qc-local-data-");
  const userDataDir = makeTempDir("qc-user-data-");
  try {
    // uTools 8.0+ 优先 getPluginLocalDataPath
    assert.strictEqual(
      resolveLocalDataDir("logs", {
        getPluginLocalDataPath: () => localDir,
        getPath: () => userDataDir,
      }),
      path.join(localDir, "logs")
    );

    // 抛错时回退到 userData/quickcommand
    assert.strictEqual(
      resolveLocalDataDir("logs", {
        getPluginLocalDataPath: () => {
          throw new Error("unsupported");
        },
        getPath: () => userDataDir,
      }),
      path.join(userDataDir, "quickcommand", "logs")
    );

    // 旧版无 getPluginLocalDataPath 时回退到 userData/quickcommand
    const resolved = getQuickcommandDataDir("cache", {
      getPath: () => userDataDir,
    });
    assert.strictEqual(resolved, path.join(userDataDir, "quickcommand", "cache"));
    assert.ok(fs.existsSync(resolved));

    // getQuickcommandFolderFile 兼容
    const file = getQuickcommandFolderFile("demo", "js", "", {
      getPluginLocalDataPath: () => localDir,
    });
    assert.strictEqual(file, path.join(localDir, "demo.js"));

    // 无扩展名兼容
    const noExt = getQuickcommandFolderFile("raw", "", "sub", {
      getPluginLocalDataPath: () => localDir,
    });
    assert.strictEqual(noExt, path.join(localDir, "sub", "raw"));

    // 无宿主 API 时兜底 os.tmpdir()/quickcommand
    assert.strictEqual(
      resolveLocalDataDir("", {}),
      path.join(os.tmpdir(), "quickcommand")
    );
  } finally {
    fs.rmSync(localDir, { recursive: true, force: true });
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
  console.log("✓ 统一路径工具兼容 getPluginLocalDataPath 与旧版回退");
}

async function testLogStoreAndManager() {
  const dir = makeTempDir("qc-logstore-");
  try {
    const store = createLogStore({ getDir: () => dir, maxRecords: 3 });
    const manager = createRunManager({ logStore: store });

    const events = [];
    const unsubscribe = manager.subscribe((e) => events.push(e.type));

    // 连续创建 4 条记录，验证最多保留 3 条并清理淘汰的 detail 文件
    const ids = [];
    for (let i = 0; i < 4; i += 1) {
      const ctx = manager.startRun({
        code: i < 2 ? "cmd_a" : "cmd_b",
        name: `命令${i}`,
        program: "quickcommand",
        trigger: i % 2 === 0 ? "manual" : "schedule",
      });
      ids.push(ctx.runId);
      ctx.appendLog({ level: i === 2 ? "error" : "log", stream: "console", text: `输出${i}` });
      await delay(5);
      ctx.finish({ status: i === 2 ? "error" : "success" });
    }

    assert.strictEqual(manager.listRuns().length, 3);
    assert.strictEqual(manager.getRunDetail(ids[0]), null);
    assert.ok(manager.getRunDetail(ids[3]));

    // 筛选（含多选来源数组与空数组）
    assert.strictEqual(manager.listRuns({ status: "error" }).length, 1);
    assert.strictEqual(manager.listRuns({ trigger: "schedule" }).length, 2);
    assert.strictEqual(manager.listRuns({ trigger: ["schedule"] }).length, 2);
    assert.strictEqual(manager.listRuns({ trigger: ["manual", "mcp"] }).length, 1);
    assert.strictEqual(manager.listRuns({ trigger: [] }).length, 3);
    assert.strictEqual(manager.listRuns({ code: "cmd_b" }).length, 2);
    assert.strictEqual(manager.listRuns({ keyword: "命令2" }).length, 1);

    // 统计
    const stats = manager.getStats();
    assert.strictEqual(stats.total, 3);
    assert.strictEqual(stats.byStatus.error, 1);
    assert.strictEqual(stats.byCode.cmd_b.errorCount, 1);

    // 指定命令禁用日志：不落盘不进列表、recordExternalLog 跳过、但仍可运行与终止
    manager.setDisabledLogCodes(["cmd_muted"]);
    assert.strictEqual(manager.isLogDisabled("cmd_muted"), true);
    const mutedEvents = [];
    const unsubMuted = manager.subscribe((e) => mutedEvents.push(e));
    const mutedCtx = manager.startRun({
      code: "cmd_muted",
      name: "静音命令",
      program: "quickcommand",
      trigger: "manual",
    });
    assert.ok(manager.getActiveRun(mutedCtx.runId));
    assert.strictEqual(manager.stopRun(mutedCtx.runId, "终止静音命令"), true);
    assert.strictEqual(mutedCtx.status, "aborted");
    assert.strictEqual(manager.getRunDetail(mutedCtx.runId), null);
    assert.strictEqual(manager.listRuns({ code: "cmd_muted" }).length, 0);
    assert.ok(
      mutedEvents.length === 1 &&
        mutedEvents[0].type === "finish" &&
        mutedEvents[0].ephemeral === true
    );
    assert.strictEqual(
      manager.recordExternalLog(
        { code: "cmd_muted", name: "静音组件" },
        { level: "error", text: "ignored" }
      ),
      null
    );
    unsubMuted();

    // 恢复启用后重新记录
    manager.setDisabledLogCodes([]);
    assert.strictEqual(manager.isLogDisabled("cmd_muted"), false);
    const restoredCtx = manager.startRun({
      code: "cmd_muted",
      name: "静音命令",
      program: "quickcommand",
      trigger: "manual",
    });
    restoredCtx.finish({ status: "success" });
    assert.strictEqual(manager.listRuns({ code: "cmd_muted" }).length, 1);

    // 桌面组件外部报错上报
    const ext = manager.recordExternalLog(
      { code: "widget_1", name: "监控组件", program: "html", trigger: "widget" },
      { level: "error", text: "ReferenceError: x is not defined" }
    );
    assert.strictEqual(ext.status, "error");
    assert.strictEqual(manager.getRunDetail(ext.runId).logs[0].level, "error");

    // 单条日志大小与数量截断
    const bigCtx = createRunContext({ code: "big", name: "大日志" });
    for (let i = 0; i < 600; i += 1) {
      bigCtx.appendLog({ level: "log", stream: "stdout", text: `line ${i}` });
    }
    const bigDetail = bigCtx.finish();
    assert.strictEqual(bigDetail.truncated, true);
    assert.ok(bigDetail.logs.length <= 500);

    // 终止后的日志应被丢弃（不污染）
    const abortCtx = createRunContext({ code: "ab", name: "中止测试" });
    abortCtx.abort("测试中止");
    assert.strictEqual(abortCtx.appendLog({ level: "log", text: "late" }), null);
    assert.strictEqual(abortCtx.status, "aborted");

    // 按命令清空 & 全部清空
    manager.clearRuns({ code: "cmd_b" });
    assert.strictEqual(manager.listRuns({ code: "cmd_b" }).length, 0);
    manager.clearRuns();
    assert.strictEqual(manager.listRuns().length, 0);

    unsubscribe();
    assert.ok(events.includes("start") && events.includes("finish"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("✓ 日志存储、淘汰、筛选、截断、外部上报与统计测试通过");
}

async function testSandboxRunner() {
  const dir = makeTempDir("qc-sandbox-");
  try {
    const store = createLogStore({ getDir: () => dir });
    const manager = createRunManager({ logStore: store });

    // 1. 6 级 console 全支持
    const ctx1 = manager.startRun({
      code: "c1",
      name: "控制台测试",
      program: "quickcommand",
      autoFinishOnIdle: true,
    });
    const cbOut = [];
    runSandboxCode({
      code: `
        console.log('l');
        console.info('i');
        console.warn('w');
        console.debug('d');
        console.error('e');
      `,
      sandboxBase: { child_process: childProcess },
      baseQuickcommand: { setTimeout, clearTimeout },
      runContext: ctx1,
      callback: (out, err) => cbOut.push({ out, err }),
    });
    await delay(20);
    const d1 = manager.getRunDetail(ctx1.runId);
    assert.deepStrictEqual(
      d1.logs.map((x) => x.level),
      ["log", "info", "warn", "debug", "error"]
    );
    assert.ok(cbOut.length >= 2);

    // 2. 同步报错保留堆栈
    const ctx2 = manager.startRun({
      code: "c2",
      name: "同步报错",
      program: "quickcommand",
      autoFinishOnIdle: true,
    });
    let syncErr = "";
    runSandboxCode({
      code: "function boom(){ throw new Error('boom-msg'); }\nboom();",
      sandboxBase: {},
      baseQuickcommand: {},
      runContext: ctx2,
      callback: (_, err) => {
        if (err) syncErr = err;
      },
    });
    assert.strictEqual(manager.getRunDetail(ctx2.runId).status, "error");
    assert.ok(syncErr.includes("boom-msg"));
    assert.ok(manager.getRunDetail(ctx2.runId).errorStack.includes("boom"));

    // 3. 异步 Promise rejection
    const ctx3 = manager.startRun({
      code: "c3",
      name: "异步拒绝",
      program: "quickcommand",
      autoFinishOnIdle: true,
    });
    await assert.rejects(
      runSandboxCode({
        code: "Promise.reject(new Error('async-boom'))",
        sandboxBase: {},
        baseQuickcommand: {},
        runContext: ctx3,
        awaitResult: true,
      }),
      /async-boom/
    );
    assert.strictEqual(manager.getRunDetail(ctx3.runId).status, "error");

    // 4. 并发 setTimeout 报错精准归属各自 runId，不串台
    const ctxA = manager.startRun({
      code: "cA",
      name: "并发A",
      program: "quickcommand",
      autoFinishOnIdle: true,
    });
    const ctxB = manager.startRun({
      code: "cB",
      name: "并发B",
      program: "quickcommand",
      autoFinishOnIdle: true,
    });
    runSandboxCode({
      code: "setTimeout(() => { throw new Error('err-from-A'); }, 25);",
      sandboxBase: {},
      baseQuickcommand: {},
      runContext: ctxA,
    });
    runSandboxCode({
      code: "setTimeout(() => { console.log('ok-from-B'); }, 35);",
      sandboxBase: {},
      baseQuickcommand: {},
      runContext: ctxB,
    });
    await delay(80);
    const dA = manager.getRunDetail(ctxA.runId);
    const dB = manager.getRunDetail(ctxB.runId);
    assert.ok(dA.logs.some((x) => x.text.includes("err-from-A")));
    assert.ok(!dB.logs.some((x) => x.text.includes("err-from-A")));
    assert.ok(dB.logs.some((x) => x.text.includes("ok-from-B")));
    assert.strictEqual(dB.status, "success");

    // 5. abort() 阻止未触发的 setTimeout 执行
    const ctxAbort = manager.startRun({
      code: "cAbort",
      name: "中止定时器",
      program: "quickcommand",
      autoFinishOnIdle: true,
    });
    let firedAfterAbort = false;
    runSandboxCode({
      code: "setTimeout(() => { console.log('should-not-run'); }, 40);",
      sandboxBase: {},
      baseQuickcommand: {},
      runContext: ctxAbort,
      callback: (out) => {
        if (out) firedAfterAbort = true;
      },
    });
    await delay(10);
    manager.stopRun(ctxAbort.runId, "测试中止");
    await delay(60);
    assert.strictEqual(firedAfterAbort, false);
    assert.strictEqual(manager.getRunDetail(ctxAbort.runId).status, "aborted");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("✓ 沙箱 6 级 console、堆栈保留、异步报错隔离与终止测试通过");
}

async function testRunCodeFileExitAndAbort() {
  if (process.platform === "win32") {
    console.log("⊘ Windows 平台跳过 POSIX shell 退出码测试");
    return;
  }
  const dir = makeTempDir("qc-proc-");
  try {
    const store = createLogStore({ getDir: () => dir });
    const manager = createRunManager({ logStore: store });

    // 1. exit 1 且无 stderr 必须判定 error
    const ctxFail = manager.startRun({
      code: "s_fail",
      name: "非零退出",
      program: "shell",
    });
    await new Promise((resolve) => {
      runCodeFile(
        "echo 'partial'\nexit 2",
        { bin: "bash", argv: "", ext: "sh", charset: { scriptCode: "utf-8", outputCode: "utf-8" } },
        false,
        () => {},
        true,
        { runContext: ctxFail, ownsContext: true, onExit: () => resolve() }
      );
    });
    const dFail = manager.getRunDetail(ctxFail.runId);
    assert.strictEqual(dFail.status, "error");
    assert.strictEqual(dFail.exitCode, 2);

    // 2. exit 0 但有 stderr 必须判定 success
    const ctxWarn = manager.startRun({
      code: "s_warn",
      name: "带进度日志成功",
      program: "shell",
    });
    await new Promise((resolve) => {
      runCodeFile(
        "echo 'progress info' >&2\necho 'done'\nexit 0",
        { bin: "bash", argv: "", ext: "sh", charset: { scriptCode: "utf-8", outputCode: "utf-8" } },
        false,
        () => {},
        true,
        { runContext: ctxWarn, ownsContext: true, onExit: () => resolve() }
      );
    });
    const dWarn = manager.getRunDetail(ctxWarn.runId);
    assert.strictEqual(dWarn.status, "success");
    assert.strictEqual(dWarn.exitCode, 0);
    assert.ok(dWarn.logs.some((x) => x.stream === "stderr" && x.text.includes("progress info")));

    // 3. abort() 真正终止运行中的子进程
    const ctxKill = manager.startRun({
      code: "s_kill",
      name: "终止外部进程",
      program: "shell",
    });
    let closed = false;
    runCodeFile(
      "sleep 5\necho 'after-sleep'",
      { bin: "bash", argv: "", ext: "sh", charset: { scriptCode: "utf-8", outputCode: "utf-8" } },
      false,
      () => {},
      true,
      { runContext: ctxKill, ownsContext: true, onExit: () => (closed = true) }
    );
    await delay(80);
    const t0 = Date.now();
    manager.stopRun(ctxKill.runId, "手动终止");
    for (let i = 0; i < 30 && !closed; i += 1) {
      await delay(50);
    }
    assert.ok(closed, "被终止的子进程应在短时间内退出");
    assert.ok(Date.now() - t0 < 3000);
    assert.strictEqual(manager.getRunDetail(ctxKill.runId).status, "aborted");

    // 4. 多字节 UTF-8 流式分片解码无乱码
    const ctxUtf8 = manager.startRun({
      code: "s_utf8",
      name: "中文分片",
      program: "shell",
    });
    await new Promise((resolve) => {
      runCodeFile(
        `node -e "const b=Buffer.from('你好世界测试中文','utf8');process.stdout.write(b.slice(0,4));setTimeout(()=>process.stdout.write(b.slice(4)),20);"`,
        { bin: "bash", argv: "", ext: "sh", charset: { scriptCode: "utf-8", outputCode: "utf-8" } },
        false,
        () => {},
        true,
        { runContext: ctxUtf8, ownsContext: true, onExit: () => resolve() }
      );
    });
    const dUtf8 = manager.getRunDetail(ctxUtf8.runId);
    const merged = dUtf8.logs.map((x) => x.text).join("");
    assert.strictEqual(merged, "你好世界测试中文");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("✓ 外部脚本退出码判错、stderr 进度兼容、子进程终止与中文流式解码测试通过");
}

(async () => {
  await testPathHelpers();
  await testLogStoreAndManager();
  await testSandboxRunner();
  await testRunCodeFileExitAndAbort();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
