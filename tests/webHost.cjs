const { chromium } = require("playwright-core");
const { origin, session } = require("../plugin/lib/webBridge");
const assert = require("node:assert/strict");
const fs = require("fs");
const token = fs.readFileSync(session, "utf8");
if (token.length !== 96) throw Error("请启动 npm run dev:proxy");
async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1512, height: 900 },
    });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const shot = async (locator, name) => {
      if (!process.env.QC_SCREENSHOTS) return;
      await page.waitForTimeout(500);
      await locator.screenshot({
        path: require("path").join(process.env.QC_SCREENSHOTS, name + ".png"),
      });
    };
    await page.goto(origin + "/?proxy#" + token);
    await page.waitForSelector(".config-page-container");
    const result = await page.evaluate(async () => {
      const remote = qcWeb.remote;
      const docs = remote.utools.db
        .allDocs("qc_")
        .filter(
          (d) =>
            d.data?.features?.code &&
            d._id === "qc_" + d.data.features.code &&
            d.data.program
        );
      const cb = new Promise((resolve) =>
        remote.quickcommand.setTimeout(() => resolve(true), 100)
      );
      const bytes = quickcomposer.data.buffer.from("苏州");
      await remote.quickcommand.asyncSleep(25);
      return {
        version: utools.getAppVersion(),
        type: remote.utools.getWindowType(),
        docs: docs.length,
        loaded: qcWeb.count,
        valid: docs.every((d) => remote.utools.db.get(d._id)?._rev === d._rev),
        mean: quickcomposer.math.statistics.mean([1, 3, 5]),
        binary: bytes.toString(),
        callback: await Promise.race([
          cb,
          new Promise((resolve) => setTimeout(() => resolve(false), 5000)),
        ]),
      };
    });
    console.log("真实代理", result);
    assert.equal(result.docs, result.loaded);
    assert.ok(result.valid && result.callback);
    assert.equal(result.mean, 3);
    assert.equal(result.binary, "苏州");
    const nav = (label) =>
      page.locator(".web-bar button").filter({ hasText: label }).click();
    await nav("调试");
    await page.getByText("检查编排兼容性", { exact: true }).click();
    console.log(await page.locator(".report").innerText());
    if (!(await page.locator(".fail").count()))
      await shot(page.locator(".web-panel"), "proxy");
    await page.getByLabel("关闭调试").click();
    await nav("运行脚本");
    await page.waitForSelector(".monaco-editor[data-uri]");
    await page.locator(".view-lines").first().click();
    await page.keyboard.press("ControlOrMeta+a");
    const source = `(async () => {
const tab = utools.ubrowser.goto("${origin}/fixture.html");
const form = tab.wait("#city").value("#city", "苏州").check("#agree", true);
for (let i = 0; i < 12; i++) form.click("#add");
const result = await form.click("#submit").markdown().run({show:false});
console.log("后台 uTools", utools.getAppVersion());
console.log("同一对象", tab === form);
console.log("订单结果", result[0].trim().split("\\n").pop());
})();`;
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
    await page.locator(".run-btn").first().click();
    await page.locator(".command-run-result").waitFor();
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll("iframe")].some((f) =>
          f.contentDocument?.body.innerText.includes("苏州-12")
        ) ||
        document
          .querySelector(".command-run-result")
          .innerText.includes("苏州-12")
    );
    await shot(page, "proxy-run");
    assert.deepEqual(errors, []);
    console.log("代理脚本操控后台 uBrowser 点击 12 次并提交通过");
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
