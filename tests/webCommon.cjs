const assert = require("node:assert/strict");

module.exports = async (browser, origin) => {
  const page = await browser.newPage({
    viewport: { width: 1370, height: 812 },
  });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(origin + "/?offline&canvas");
    const menu = page.locator(".palette:not(.popup)");
    await menu.waitFor();
    assert.equal(
      await menu.locator(".category").filter({ hasText: "常用" }).count(),
      0
    );
    const pin = async (label) => {
      const button = menu.getByLabel("置顶" + label, { exact: true });
      await button.hover();
      await button.click();
    };
    await pin("设置变量");
    await pin("打印日志");
    const common = (panel) => panel.locator("section").first();
    const names = async (panel) =>
      (await common(panel).locator(".op span.ellipsis").allTextContents()).map(
        (s) => s.trim()
      );
    await common(menu)
      .getByLabel("取消置顶设置变量")
      .dragTo(common(menu).getByLabel("取消置顶打印日志"));
    assert.deepEqual(await names(menu), ["打印日志", "设置变量"]);
    await menu.getByLabel("搜索节点").fill("发送系统消息");
    await pin("系统通知");
    await menu.getByLabel("搜索节点").clear();
    await page.getByLabel("试用逻辑控制").click();
    await page.getByLabel("在否则中添加").click();
    const popup = page.locator(".palette.popup");
    await popup.waitFor();
    assert.deepEqual(await names(popup), ["打印日志", "设置变量", "系统通知"]);
    await common(popup).getByLabel("取消置顶系统通知").click();
    assert.deepEqual(await names(menu), ["打印日志", "设置变量"]);
    await popup.getByLabel("搜索节点").fill("添加延时");
    await popup.locator(".op").first().click();
    await popup.waitFor({ state: "hidden" });
    const expected = ["打印日志", "设置变量", "添加延时"];
    assert.deepEqual(await names(menu), expected);
    await page.reload();
    await menu.waitFor();
    assert.deepEqual(await names(menu), expected);
    // 常用区新增一行会改变 scrollTop，用户看到的原节点应留在原位。
    const images = menu.locator("section").filter({
      has: page.locator(".category", { hasText: "图片处理" }),
    });
    await images.locator(".category").click();
    const row = images.locator(".op").first();
    await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const top = async () => (await row.boundingBox()).y;
    const before = await top();
    const blocks = page.locator(".vue-flow__node-block");
    const count = await blocks.count();
    await row.dragTo(page.locator("section.field"), {
      targetPosition: { x: 370, y: 325 },
    });
    await blocks.nth(count).waitFor();
    assert.ok(Math.abs((await top()) - before) < 1, "拖入节点后侧栏发生跳动");
    await menu.getByLabel("搜索节点").fill("图片");
    assert.equal(await menu.locator(".entries").evaluate((el) => el.scrollTop), 0);
    console.log("常用节点同步、置顶拖动、旧名搜索、刷新恢复和侧栏滚动位置通过");
  } finally {
    await page.close();
  }
};
