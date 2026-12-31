const assert = require("node:assert/strict");

module.exports = async function checkEnvironment(browser, origin) {
  for (const mac of [true, false]) {
    const page = await browser.newPage({
      viewport: { width: 1290, height: 760 },
    });
    page.setDefaultTimeout(10000);
    try {
      await page.addInitScript(
        (mac) =>
          Object.defineProperty(navigator, "platform", {
            value: mac ? "MacIntel" : "Win32",
          }),
        mac
      );
      await page.goto(origin + "/?offline&canvas");
      await page.waitForSelector(".examples");
      await page.evaluate((mac) => {
        window.probe = {
          platform: mac ? "darwin" : "win32",
          compiler: mac ? true : "test",
          features: mac
            ? { swift: { cached: true } }
            : { recorder: { cached: true }, window: { cached: true } },
          permissions: { accessibility: true, screen: true, input: true },
        };
        window.quickcomposer.environment = {
          check: async () => structuredClone(window.probe),
        };
        window.dispatchEvent(new Event("focus"));
      }, mac);
      const menu = page.locator(".palette:not(.popup)");
      const current = menu.locator(".category-row").filter({
        hasText: mac ? "Mac自动化" : "Win自动化",
      });
      assert.equal(await menu.getByText("系统自动化", { exact: true }).count(), 0);
      const missing = mac ? "xcode-select --install" : ".NET Framework";
      const status = current.locator(".environment-icon");
      await status.locator(".ok").waitFor();
      await status.hover();
      const tooltip = page.locator(".q-tooltip");
      await tooltip.waitFor();
      assert.match(await tooltip.innerText(), /已就绪/);
      await page.evaluate(() => {
        window.probe.compiler = false;
        window.probe.permissions = { accessibility: false, screen: false, input: false };
        for (const item of Object.values(window.probe.features))
          item.cached = false;
        window.dispatchEvent(new Event("focus"));
      });
      await status.locator(".warn").waitFor();
      assert.ok((await tooltip.innerText()).includes(missing));
      await status.click();
      await page
        .locator(".environment-details")
        .filter({ hasText: missing })
        .waitFor();
      await page.getByLabel("关闭环境信息").click();
      await page.getByLabel("搜索节点").fill(mac ? "点击窗口文字" : "聚焦窗口");
      await page.locator(".palette .op").first().click();
      await page.locator(".environment-warning").first().waitFor();
      if (!(await page.locator(".config").isVisible()))
        await page.locator("article strong").first().click();
      const panel = page.locator(".config .environment-panel");
      const text = await panel.innerText();
      assert.ok(text.includes(missing));
      assert.equal(text.includes("屏幕录制"), mac);
      assert.ok(!text.includes("输入监控"));
      await page
        .locator(".dock button")
        .filter({ hasText: "积木视图" })
        .click();
      await page
        .locator(".outline.editable .environment-warning")
        .first()
        .waitFor();
      await page.evaluate(() => {
        window.probe.compiler = true;
        window.probe.permissions = {
          accessibility: true,
          screen: true,
          input: false,
        };
        for (const item of Object.values(window.probe.features))
          item.cached = true;
        window.dispatchEvent(new Event("qc-automation-built"));
      });
      await page
        .locator(".environment-warning")
        .first()
        .waitFor({ state: "hidden" });
      await panel.waitFor({ state: "hidden" });
      if (mac) {
        await page.getByLabel("返回画布").click();
        await checkPicker(page);
      }
    } finally {
      await page.close();
    }
  }
  console.log("macOS 和 Windows 自动化环境提示及编译后刷新通过");
};

async function checkPicker(page) {
  await page.evaluate(() => {
    window.quickcomposer.macos = {
      tools: {
        pickElement: async (mode) => ({
          app: "示例",
          id: "com.example.demo",
          windowId: 1234,
          windowTitle: "验证窗口",
          kind:
            mode === "application"
              ? "AXApplication"
              : mode === "pressButton"
              ? "AXButton"
              : "AXWindow",
          name: mode === "pressButton" ? "验证" : "示例",
          index: 3,
        }),
      },
    };
  });
  async function select(label, result = label) {
    await page.getByLabel("搜索节点").fill(label);
    await page
      .locator(".palette .op")
      .filter({ hasText: result })
      .first()
      .click();
  }
  async function pick(label, expected) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.waitForFunction((values) => {
      const inputs = Array.from(
        document.querySelectorAll(".config input,.config textarea"),
        (el) => el.value
      );
      return (
        JSON.stringify(inputs.slice(-values.length)) === JSON.stringify(values)
      );
    }, expected);
  }
  await select("启动或激活应用");
  await pick("拾取窗口", ["com.example.demo", "1234"]);
  await pick("拾取应用", ["com.example.demo", ""]);
  await select("点击窗口按钮", "按按钮名称或标识");
  await pick("拾取按钮", ["示例", "验证"]);
  await select("激活窗口");
  await pick("拾取访达窗口", ["3"]);
  await select("识别窗口元素", "获取元素信息");
  await page.locator(".config").filter({ hasText: "返回所属应用" }).waitFor();
}
