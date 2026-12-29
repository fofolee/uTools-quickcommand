const { chromium } = require("playwright-core");
const { origin, session } = require("../plugin/lib/webBridge");
const fs = require("fs");
const assert = require("node:assert/strict");
const token = fs.readFileSync(session, "utf8");
if (token.length !== 64) throw Error("请使用普通 dev:web 会话运行测试");
async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1512, height: 900 },
    });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const shot = async (name) => {
      await page.waitForTimeout(550);
      if (process.env.QC_SCREENSHOTS)
        await page.screenshot({
          path: require("path").join(process.env.QC_SCREENSHOTS, name + ".png"),
        });
    };
    await page.goto(origin + "/?debug");
    await page.waitForSelector(".config-page-container");
    const counts = await page.evaluate(async () => {
      const data = await qcWeb.call("commands.snapshot");
      const results = {
        remote: data.docs.length,
        active: data.enabled.length,
        loaded: qcWeb.count,
        notFound: 0,
        storage: 0,
      };
      const root = document.querySelector("#q-app").__vue_app__._instance.proxy;
      const list = root.commandManager.state.allQuickCommands;
      for (const doc of data.docs) {
        if (!list[doc.data.features.code]) results.notFound++;
        if (localStorage.getItem("qc:doc:" + doc._id)) results.storage++;
      }
      results.total = Object.keys(list).length;
      return results;
    });
    assert.equal(counts.remote, counts.loaded);
    assert.equal(counts.notFound, 0);
    assert.equal(counts.storage, 0);
    console.log("插件命令加载", counts);
    await page.locator(".web-bar button").filter({ hasText: "调试" }).click();
    await page.getByText("检查编排兼容性", { exact: true }).click();
    console.log("REPORT", await page.locator(".report").innerText());
    await page.getByLabel("关闭调试").click();
    const nav = (label) =>
      page.locator(".web-bar button").filter({ hasText: label }).click();
    await nav("可视化编排");
    await page.waitForSelector(".composer-canvas.editor");
    await page
      .locator("button")
      .filter({ hasText: "试用循环" })
      .first()
      .click();
    await shot("before");
    const block = page
      .locator(".vue-flow__node-block")
      .filter({ hasText: "练习分数" })
      .first();
    const rect = await block.boundingBox();
    await page.mouse.move(rect.x + 18, rect.y + 18);
    await page.mouse.down();
    await page.mouse.move(rect.x + 65, rect.y - 145, { steps: 24 });
    await page.mouse.up();
    await page.mouse.move(900, 175);
    await shot("after");
    assert.ok((await block.boundingBox()).y < rect.y - 120);
    const host = await page.evaluate(async () => {
      const host = await qcWeb.call("host");
      const flow = utools.ubrowser
        .goto(location.origin + "/fixture.html")
        .wait("#city")
        .value("#city", "苏州")
        .check("#agree", true);
      for (let i = 0; i < 12; i++) flow.click("#add");
      return [
        host.version,
        host.windowType,
        qcWeb.count,
        await flow.click("#submit").run(),
      ];
    });
    assert.equal(host[3][0], "苏州-12");
    console.log("后台网页测试", host);
    await nav("命令管理");
    await page.waitForSelector(".config-page-container");
    await nav("可视化编排");
    await block.waitFor();
    await page.waitForTimeout(600);
    assert.ok((await block.boundingBox()).y < rect.y - 100);
    await page.goto(origin + "/?local&debug");
    await page.waitForSelector(".config-page-container");
    const api = await page.evaluate(async () => {
      const { ok, error } = await qcMcp.call("qc_get_environment", {});
      return [
        ok,
        error,
        await evalCodeInSandbox("quickcomposer.math.basic.sqrt(81)"),
        typeof quickcommand.askAI,
        typeof quickcommand.showInputBox,
        typeof quickcomposer.data.zlib.compressData,
        typeof quickcomposer.invoke,
        typeof quickcomposer.system.path.join,
      ];
    });
    assert.equal(api[0], true);
    assert.equal(api[2], 9);
    await page.locator(".web-bar button").filter({ hasText: "调试" }).click();
    console.log(
      "avail",
      await page.locator(".results .ok").count(),
      await page.locator(".results div").count()
    );
    await page
      .locator(".web-panel input[type=file]")
      .last()
      .setInputFiles({
        name: "orders.txt",
        mimeType: "text/plain",
        buffer: Buffer.from(" 订单 "),
      });
    await page.getByText("/imports/orders.txt").waitFor();
    assert.equal(
      await page.evaluate(() =>
        evalCodeInSandbox(
          '(async()=>quickcomposer.data.string.trim(await quickcomposer.file.operation({operation:"read",filePath:"/imports/orders.txt",encoding:"utf8",readMode:"all"})))()'
        )
      ),
      "订单"
    );
    await page.getByLabel("关闭调试").click();
    const text = (s) => page.getByText(s, { exact: true }).first();
    await page.getByRole("tab", { name: "默认" }).click();
    await text("新建命令").click();
    await page.getByLabel("命令名称").fill("订单数据汇总");
    await page.waitForSelector(".monaco-editor[data-uri]");
    await page.locator(".view-lines").first().click();
    const source = `const raw = " 苏州,杭州,苏州,北京,杭州,苏州 ";
const cities = quickcomposer.data.string.trim(raw).split(",");
const counts = {};
for (const city of cities) {
  counts[city] = (counts[city] || 0) + 1;
}
console.log("处理订单 " + cities.length + " 条");
console.log(counts);
console.log("运行平台", utools.getAppVersion());`;
    await page.keyboard.press("ControlOrMeta+a");
    await page.evaluate((text) => {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      document.activeElement.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        })
      );
    }, source);
    await shot("editor");
    await page.locator(".command-config .run").click();
    await page.locator(".command-run-result").waitFor();
    await shot("run");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    await page.locator(".command-config .save").click();
    await page.waitForTimeout(800);
    await page.reload();
    await page.waitForSelector(".start-page");
    await shot("saved");
    await page.getByRole("tab", { name: "未分类" }).click();
    await text("订单数据汇总").waitFor();
    await shot("orders");
    await page.locator(".settings-trigger").click();
    await page
      .locator(".settings-drawer nav button")
      .filter({ hasText: "日志中心" })
      .click();
    await shot("logs");
    assert.deepEqual(errors, []);
    console.log("主页面、拖拽、虚拟文件、脚本编辑运行、保存重载和日志入口通过");
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
