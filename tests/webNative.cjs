// Run the browser helper against an isolated temporary profile, never a
// browser currently selected in the user's plugin.
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { origin } = require("../plugin/lib/webBridge");
async function checkCookie() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "qc-cookie-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chrome",
      headless: true,
      args: [
        "--remote-debugging-port=0",
        "--remote-debugging-address=127.0.0.1",
      ],
    });
    const page = context.pages()[0];
    const url = origin + "/fixture.html";
    await page.goto(url);
    await context.addCookies(
      ["remove", "keep"].map((name) => ({ name, value: "test", url }))
    );
    const port = Number(
      fs
        .readFileSync(path.join(profile, "DevToolsActivePort"), "utf8")
        .split("\n")[0]
    );
    const client = require("../plugin/lib/quickcomposer/browser/client");
    await assert.rejects(client.switchClientByPort({ value: port }), /整数/);
    await client.switchClientByPort(port);
    const tabs = require("../plugin/lib/quickcomposer/browser/tabs");
    const actions = require("../plugin/lib/quickcomposer/browser/execScript");
    const target = (await tabs.getTabs()).find(t => t.url === url);
    const tab = { by: "id", searchValue: target.id };
    await tabs.activateTab(tab);
    await page.evaluate(() => {
      const el = document.createElement("div");
      el.id = "usage";
      el.textContent = "近5小时用量 12%";
      document.body.appendChild(el);
    });
    const selector = "[id='usage']";
    await actions.waitForElement(tab, selector, 3000);
    assert.equal(await actions.getText(tab, selector), "近5小时用量 12%");
    const requests = new Set();
    const session = require("../plugin/lib/webBridge/composerSession")({
      quickcomposer: { browser: actions },
      quickcommand: { askAI: (_, __, options) => options.signal },
    }, requests);
    const signal = session.askAI();
    const pending = session.browser.executeScript(tab, `
      window.phase = 1;
      await new Promise(resolve => setTimeout(resolve, 500));
      window.phase = 2;
    `);
    await page.waitForFunction(() => window.phase === 1);
    session.close(true);
    await assert.rejects(pending);
    assert.equal(signal.aborted, true);
    assert.equal(requests.size, 0);
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => window.phase), 1);
    assert.equal(await actions.getText(tab, selector), "近5小时用量 12%");
    console.log("停止编排后 CDP 页面等待中止，标签页仍可使用");
    const {
      deleteCookie,
    } = require("../plugin/lib/quickcomposer/browser/cookie");
    await deleteCookie({ by: "url", searchValue: url }, "remove");
    assert.deepEqual(
      (await context.cookies(url)).map((c) => c.name),
      ["keep"]
    );
    console.log("隔离 Chrome 删除指定测试 Cookie 并保留另一项通过");
  } finally {
    await context?.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
async function checkProcess() {
  const csharp = require("../plugin/lib/csharp");
  const original = csharp.runCsharpFeature;
  const calls = [];
  try {
    csharp.runCsharpFeature = async (feature, args) => {
      assert.equal(feature, "process");
      calls.push(args);
      return "ok";
    };
    const {
      startProcess,
    } = require("../plugin/lib/quickcomposer/windows/process");
    const path = "C:\\Program Files\\fixture.exe";
    const args = ["-type", "start", "-path", path];
    await startProcess(path);
    await startProcess(path, '--title "a b"');
    assert.deepEqual(calls, [args, [...args, "-args", '--title "a b"']]);
    console.log("Windows 进程启动参数模拟测试通过");
  } finally {
    csharp.runCsharpFeature = original;
  }
}

async function checkService() {
  const csharp = require("../plugin/lib/csharp");
  const original = csharp.runCsharpFeature;
  const calls = [];
  let status = "Running";
  try {
    csharp.runCsharpFeature = async (feature, args) => {
      assert.equal(feature, "service");
      calls.push(args[1]);
      if (args[1] === "list")
        return JSON.stringify([{ name: "fixture", status }]);
      assert.equal(args[3], "fixture");
      status = args[1] === "start" ? "Running" : "Stopped";
      return "ok";
    };
    const service = require("../plugin/lib/quickcomposer/windows/service");
    await service.stopService("fixture");
    await service.startService("fixture");
    await service.restartService("fixture");
    assert.deepEqual(calls, ["stop", "start", "list", "stop", "list", "start"]);
    console.log("Windows 服务控制使用模拟系统调用通过");
  } finally {
    csharp.runCsharpFeature = original;
  }
}
checkProcess()
  .then(checkService)
  .then(checkCookie)
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
