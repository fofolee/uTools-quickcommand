// Opt-in macOS integration test. Uses a temporary AppKit window and actual clicks.
// Run with node tests/macAutomation.cjs on an idle, authorized test desktop.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const vm = require("node:vm");
const id = "org.quickcommand.SwiftFixture";

async function check(dir) {
  global.utools = { getPluginLocalDataPath: () => dir };
  global.window = { processPlatform: "darwin" };
  const helper = require("../plugin/lib/swift");
  const mac = require("../plugin/lib/quickcomposer/macos");
  const recorder = require("../plugin/lib/recorder");
  const { appendAction, buildSteps } = await import(
    "../src/js/composer/recording/steps.js"
  );
  const { upgrade } = await import("../src/js/composer/core/legacy.js");
  const { compile } = await import("../src/js/composer/core/compile.js");
  const perms = await helper.invoke("permissions");
  assert.ok(
    perms.accessibility && perms.input,
    "测试宿主需要辅助功能与输入监控权限"
  );
  const app = path.join(dir, "QCTest.app");
  const bin = path.join(app, "Contents/MacOS/QCTest");
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  fs.writeFileSync(
    path.join(app, "Contents/Info.plist"),
    `<plist version="1.0"><dict>
 <key>CFBundleIdentifier</key><string>${id}</string>
 <key>CFBundleName</key><string>QCTest</string>
 <key>CFBundleExecutable</key><string>QCTest</string>
 <key>CFBundlePackageType</key><string>APPL</string>
 </dict></plist>`
  );
  execFileSync("/usr/bin/xcrun", [
    "swiftc",
    path.join(__dirname, "fixtures/macAutomation.swift"),
    "-o",
    bin,
  ]);
  execFileSync("/usr/bin/codesign", ["--force", "--sign", "-", app]);
  const fixture = spawn(bin);
  let stop;
  try {
    for (let i = 0; i < 40; i++) {
      if ((await mac.app.getFrontmost()).pid === fixture.pid) break;
      await delay(100);
    }
    assert.equal((await mac.app.getFrontmost()).pid, fixture.pid);
    const items = await mac.tools.listElements(id);
    const inputs = items.filter((x) => x.input);
    assert.equal(inputs.length, 1);
    const input = inputs[0];
    assert.equal(input.inputIndex, 1);
    assert.equal(items[input.parent].kind, "AXWindow");
    const events = [];
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("录制器启动超时")), 5000);
      stop = recorder.start(
        (e) => {
          if (e.app === id || e.target?.id === id || e.inputTarget)
            appendAction(events, e);
        },
        (msg) => {
          if (msg) reject(Error(msg));
        },
        {
          elements: true,
          text: true,
          onReady: () => {
            clearTimeout(timer);
            resolve();
          },
        }
      );
    });
    async function until(predicate, message) {
      for (let i = 0; i < 60; i++) {
        if (events.some(predicate)) return;
        await delay(25);
      }
      throw Error(message);
    }
    await until((e) => e.kind === "focus", "未录制测试窗口");
    await mac.tools.clickElement(id, "", "AXTextField", input.name, 1, true);
    await until((e) => e.inputTarget, "未识别输入框点击");
    await mac.tools.fillInput(id, "", input.name, "中文 Swift Test", 1);
    await until(
      (e) => e.kind === "text" && e.value === "中文 Swift Test",
      "未录制中文填写"
    );
    await mac.tools.clickElement(id, "", "AXButton", "验证", 1, true);
    await until((e) => e.target?.op === "pressButton", "未识别按钮点击");
    stop();
    const { macosCommands } = await import(
      "../src/js/composer/commands/macosCommands.js"
    );
    const find = (value) =>
      macosCommands.commands.find(
        (d) =>
          d.value === value || d.subCommands?.some((s) => s.value === value)
      );
    const { commands } = buildSteps(
      events,
      "",
      { commands: [], customVariables: [] },
      find
    );
    assert.deepEqual(
      commands.map((c) => c.label),
      ["启动或激活应用", "填写输入框", "点击元素"]
    );
    assert.equal(
      commands.at(-1).value,
      "quickcomposer.macos.tools.clickElement"
    );
    assert.equal(
      commands.at(-1).subCommand,
      "quickcomposer.macos.tools.pressButton"
    );
    const flows = upgrade([{ commands }], find);
    assert.deepEqual(
      flows[0].nodes.map((n) => n.op),
      [
        "quickcomposer.macos.app.launch",
        "quickcomposer.macos.tools.fillInput",
        "quickcomposer.macos.tools.pressButton",
      ]
    );
    assert.ok(flows[0].nodes.every((n) => n.inputs[0].value === id));
    await mac.tools.fillInput(id, "", input.name, "", 1);
    await mac.tools.pressButton(id, "verify", false, true);
    await mac.tools.waitElement(id, "", "AXStaticText", "验证失败", 1);
    await vm.runInNewContext(compile(flows), { quickcomposer: { macos: mac } });
    await mac.tools.waitElement(id, "", "AXStaticText", "验证通过", 1);
    await mac.tools.waitElement(
      id,
      "",
      "AXStaticText",
      "验证失败",
      1,
      "disappear"
    );
    console.log(
      "Swift 窗口枚举、安全输入过滤、点击录制、中文填写、编排生成和回放通过"
    );
  } finally {
    stop?.();
    fixture.kill();
  }
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qc-automation-"));
async function repeat() {
  for (let i = 0; i < 3; i++) {
    await check(dir);
    fs.rmSync(path.join(dir, "QCTest.app"), { recursive: true, force: true });
  }
}
repeat()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(dir, { recursive: true, force: true }));
