const assert = require("node:assert/strict");
// 使用真实设置、请求组装、流解析和对话存储，仅拦截离线测试模型的 HTTP 请求。
module.exports = async function testAgentContext(page, origin) {
  try {
    let summaries = 0,
      requests = [];
    await page.route("https://example.test/**", async (route) => {
      const data = route.request().postDataJSON();
      const summary = data.messages[0].content.includes("对话摘要器");
      if (summary) {
        summaries++;
        await new Promise((r) => setTimeout(r, 750));
      } else requests.push(data.messages);
      await route.fulfill({
        headers: {
          "Content-Type": "text/event-stream",
          "Access-Control-Allow-Origin": "*",
        },
        body:
          "data: " +
          JSON.stringify({
            choices: [
              {
                delta: {
                  content: summary
                    ? "已完成表格清洗"
                    : requests.length === 1
                    ? "数据".repeat(10200)
                    : "任务完成",
                },
              },
            ],
          }) +
          "\n\ndata: [DONE]\n\n",
      });
    });
    const btn = (name) =>
      page.getByRole("button", { name, exact: true }).first();
    await page.goto(origin + "/?offline#/composer");
    await btn("AI 绘制").click();
    await btn("mock").click();
    await page.getByText("添加和管理模型").click();
    const field = page.locator('input[placeholder="默认 256"]');
    assert.equal(await field.getAttribute("type"),"text");
    assert.equal(await field.getAttribute("inputmode"),"numeric");
    await field.fill("1");
    await btn("保存").click();
    await page.getByText(/上下文窗口请填写/).waitFor();
    await field.fill("32");
    await btn("保存").click();
    await field.waitFor({ state: "detached" });
    async function send(text) {
      const input = page.locator(".ai-assistant textarea").first();
      await input.fill(text);
      await input.press("Enter");
    }
    await send("清洗数据");
    await page.waitForFunction(() =>
      document.body.innerText.includes("数据数据数据")
    );
    await send("继续分析");
    await page.getByText(/正在用当前模型压缩/).waitFor();
    await btn("查看摘要").waitFor();
    await page.getByText("任务完成", { exact: true }).waitFor();
    await btn("查看摘要").click();
    await page.getByText("已完成表格清洗", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await page.reload();
    await btn("AI 绘制").click();
    await btn("历史对话").click();
    await page.locator(".history-panel").getByText("清洗数据").click();
    await btn("查看摘要").waitFor();
    await send("检查结果");
    await page.getByText("任务完成", { exact: true }).nth(1).waitFor();
    assert.equal(requests.length, 3);
    assert(requests.at(-1).some((x) => x.content.includes("已完成表格清洗")));
    assert(!requests.at(-1).some((x) => x.content.includes("数据数据数据")));

    assert.equal(summaries, 1);
    console.log("上下文设置、压缩提示、摘要查看及刷新后续接通过");
  } finally {
    await page.close();
  }
};
