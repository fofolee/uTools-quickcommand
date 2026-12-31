const { chromium } = require("playwright-core");
const { origin, session } = require("../plugin/lib/webBridge");
const assert = require("node:assert/strict");
const fs = require("fs");
const token = fs.readFileSync(session, "utf8");
if (token.length !== 96) throw Error("请启动 npm run dev:proxy");
async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1512, height: 900 },
    });
    const page = await context.newPage();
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
    await page.goto(origin);
    await page.waitForSelector(".config-page-container");
    assert.equal(await page.evaluate(() => !!window.qcWeb.remote), true);
    const tab = await context.newPage();
    tab.on("pageerror", (e) => errors.push(e.message));
    tab.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 160));
    });
    await tab.goto(origin);
    await tab.waitForSelector(".config-page-container");
    await tab.reload();
    await tab.waitForSelector(".config-page-container");
    await tab.waitForFunction(
      () =>
        document.querySelector("#q-app").__vue_app__._instance.proxy.membership
          .status !== "loading"
    );
    const state = await tab.evaluate(() => {
      const app = document.querySelector("#q-app").__vue_app__._instance.proxy;
      const user = qcWeb.remote.utools.getUser();
      const preload = qcWeb.remote.preload;
      const key = "cfg_aiConfigs";
      const models = qcWeb.remote.utools.dbStorage.getItem(key);
      const webModels = app.utools.dbStorage.getItem(key);
      return {
        modelsMatch: JSON.stringify(models) === JSON.stringify(webModels),
        modelCount: models?.length || 0,
        userMatches:
          !!user === !!app.membership.user &&
          user?.nickname === app.membership.user?.nickname,
        loaded: qcWeb.count,
        proxy: !!qcWeb.remote,
        missing: Object.keys(preload).filter(
          (k) => k !== "webNative" && !(k in window)
        ),
        dock: typeof window.openCommandDock,
      };
    });
    assert.equal(state.modelsMatch, true);
    await tab.locator('.settings-trigger:visible, button[aria-label="设置"]:visible').first().click();
    await tab
      .locator(".settings-drawer nav button")
      .filter({ hasText: "AI 设置" })
      .click();
    await tab.waitForSelector(".settings-panel.config");
    assert.equal(
      await tab.locator(".settings-panel.config .entry").count(),
      state.modelCount
    );
    assert.equal(
      await tab.evaluate(
        () => localStorage.getItem("qc:store:cfg_aiConfigs") === null
      ),
      true
    );
    assert.equal(state.userMatches, true);
    assert.equal(state.proxy, true);
    assert.ok(Number.isInteger(state.loaded));
    assert.deepEqual(state.missing, []);
    assert.equal(state.dock, "function");
    console.log("普通地址、新标签、刷新、账号及 preload 导出核对通过");
    await tab.close();
    const audit = await page.evaluate(async () => {
      const host = await qcWeb.call("api.inventory");
      function absent(root) {
        const cache = new Map();
        function lookup(name) {
          if (cache.has(name)) return cache.get(name);
          const i = name.lastIndexOf(".");
          const obj = i < 0 ? root : lookup(name.slice(0, i));
          const value = obj?.[name.slice(i + 1)];
          cache.set(name, value);
          return value;
        }
        return Object.keys(host).filter((n) => typeof lookup(n) !== "function");
      }
      const remoteMissing = absent(qcWeb.remote);
      const missing = absent(window);
      return {
        count: Object.keys(host).length,
        pluginMissing: Object.keys(host).filter((n) => !host[n]),
        proxyLoss: remoteMissing.filter((n) => host[n]),
        webLoss: missing.filter((n) => host[n]),
      };
    });
    console.log("插件原始对象、代理和 Web 脚本对照", audit);
    assert.deepEqual(audit.proxyLoss, []);
    assert.deepEqual(audit.webLoss, []);
    const response = await page.evaluate(() => {
      const {
        data: { array, string },
        network: { url },
      } = quickcomposer;
      const a = [
        { k: "A", v: 2 },
        { k: "A", v: 4 },
        { k: "B", v: 6 },
      ];
      const b = [
        { k: "B", v: 8 },
        { k: "C", v: 10 },
      ];
      const values = (items) => items.map((x) => x.v);
      const result = {
        join: string.join(["东", "西"], "/"),
        group: values(array.group(a, "k").A),
        aggregate: ["sum", "avg", "max", "min", "count"].map((op) =>
          array.aggregate(a, op, "v")
        ),
        diff: values(array.diff(a, b, "k")),
        intersect: values(array.intersect(a, b, "k")),
        union: values(array.union(a, b, "k")),
        chunk: array.chunk([1, 2, 3], 2),
        path: url.parsePath("/orders?a=1#ok"),
        host: url.parseHost("localhost:8080"),
        parts: url.parseComponents("https://example.org:8443/a?b=1#c"),
      };
      return result;
    });
    assert.deepEqual(response, {
      join: "东/西",
      group: [2, 4],
      aggregate: [12, 4, 6, 2, 3],
      diff: [2],
      intersect: [6],
      union: [2, 6, 10],
      chunk: [[1, 2], [3]],
      path: { pathname: "/orders", search: "?a=1", hash: "#ok" },
      host: { hostname: "localhost", port: "8080" },
      parts: {
        protocol: "https:",
        username: "",
        password: "",
        hostname: "example.org",
        port: "8443",
        pathname: "/a",
        search: "?b=1",
        hash: "#c",
      },
    });
    const dir = fs.mkdtempSync(require("os").tmpdir() + "/qc-archive-");
    try {
      const file = dir + "/原文.txt";
      const bytes = Buffer.from("归档往返\n\u0000");
      fs.writeFileSync(file, bytes);
      await page.evaluate(async (file) => {
        const archive = quickcomposer.file.archive;
        await archive("compress", "gzip", file, file + ".gz");
        await archive("extract", "gzip", file + ".gz", file + ".copy");
      }, file);
      assert.deepEqual(fs.readFileSync(file + ".copy"), bytes);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    console.log("真实插件数组、字符串、URL 和 GZIP 往返通过");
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
    assert.equal(await page.locator(".web-bar").count(), 0);
    await page.goto(origin + "/?proxy&debug");
    await page.waitForSelector(".web-bar");
    const nav = (label) =>
      page.locator(".web-bar button").filter({ hasText: label }).click();
    await nav("调试");
    await page.getByText("检查编排兼容性", { exact: true }).click();
    console.log(await page.locator(".report").innerText());
    if (!(await page.locator(".fail").count()))
      await shot(page.locator(".web-panel"), "proxy");
    await page.getByLabel("关闭调试").click();
    await page.goto(origin + "/?proxy#/code");
    await page.waitForSelector(".command-editor");
    assert.equal(await page.locator(".web-bar").count(), 0);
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
