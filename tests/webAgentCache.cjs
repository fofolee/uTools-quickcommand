const assert = require("node:assert/strict");
module.exports = async function testAgentCache(page, origin) {
  try {
    page.setDefaultTimeout(7500);
    await page.addInitScript(() => {
      if (window !== window.top || localStorage.getItem("seed")) return;
      localStorage.setItem("seed", "1");
      const put = (id, data) =>
        localStorage.setItem("qc:doc:" + id, JSON.stringify({ _id: id, data }));
      const items = ["a", "b"].map((id, i) => ({
        id,
        updatedAt: Date.now() - i * 1000,
        title: "缓存测试" + id,
        hasMessages: true,
      }));
      put("qca_index_management-assistant", { active: "a", items });
      for (const { id, title } of items) {
        put("qca_" + id, {
          messages: [
            { role: "user", content: title },
            { role: "assistant", content: "旧消息" + id },
          ],
        });
        localStorage.setItem(
          "qc_script_draft:" + id,
          JSON.stringify({ program: "html", cmd: "<div>" + title + "</div>" })
        );
        localStorage.setItem(
          "qc_canvas_draft:" + id,
          JSON.stringify({ flows: [{ name: title }], history: [[]] })
        );
      }
    });
    await page.goto(origin + "/?offline");
    await page.getByText("缓存测试a", { exact: true }).first().click();
    await page.getByText("旧消息a", { exact: true }).first().waitFor();
    const btn = (name) =>
      page.getByRole("button", { name, exact: true }).last();
    const counts = () =>
      page.evaluate(() =>
        Object.fromEntries(
          Object.entries(window.qcAgentFiles.usage()).map(([k, v]) => [
            k,
            v.count,
          ])
        )
      );
    await page.evaluate(() => {
      for (const id of ["a", "b"])
        for (const group of ["artifacts", "traces", "checkpoints"])
          window.qcAgentFiles.write(group, id, "test", { content: "value" });
    });
    assert.deepEqual(await counts(), {
      drafts: 4,
      artifacts: 2,
      traces: 2,
      checkpoints: 2,
    });
    await btn("历史对话").click();
    await page
      .locator(".history-panel .q-item")
      .filter({ hasText: "缓存测试a" })
      .getByRole("button", { name: "删除对话" })
      .click();
    await btn("删除").click();
    await page.waitForFunction(
      () => window.qcAgentFiles.usage().drafts.count === 2
    );
    assert.deepEqual(await counts(), {
      drafts: 2,
      artifacts: 1,
      traces: 1,
      checkpoints: 1,
    });
    assert(
      await page.evaluate(
        () =>
          window.qcAgentFiles
            .read("drafts", "b", "script")
            .cmd.includes("缓存测试b") &&
          !window.qcAgentFiles.read("drafts", "a", "script")
      )
    );
    await page.keyboard.press("Escape");
    if (!(await btn("mock").isVisible()))
      await page.getByText("缓存测试b", { exact: true }).first().click();
    await btn("mock").click();
    await page.getByText("添加和管理模型").first().click();
    await btn("缓存管理").click();
    const clear = page.getByRole("button", { name: /清理所选/ });
    await clear.click();
    await btn("取消").click();
    assert.equal((await counts()).artifacts, 1);
    await clear.click();
    await btn("确认清理").click();
    await page
      .getByText(/已释放/)
      .first()
      .waitFor();
    assert.deepEqual(await counts(), {
      drafts: 2,
      artifacts: 0,
      traces: 0,
      checkpoints: 1,
    });
    await page.locator(".cache-row").filter({ hasText: "本机草稿" }).click();
    await clear.click();
    await page
      .getByText(/撤销记录会丢失/)
      .first()
      .waitFor();
    await btn("确认清理").click();
    await page.waitForFunction(
      () => window.qcAgentFiles.usage().drafts.count === 0
    );
    assert(
      await page.evaluate(
        () =>
          localStorage.getItem("qc:doc:qca_b").includes("旧消息b") &&
          localStorage.getItem("qc:store:cfg_aiConfigs").includes("mock")
      )
    );
    console.log("AI 设置缓存用量、取消与确认、旧数据迁移及按对话删除通过");
  } finally {
    await page.close();
  }
};
