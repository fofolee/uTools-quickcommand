const assert = require("node:assert/strict");
module.exports = async function testScriptDraft(page, origin) {
  try {
    page.setDefaultTimeout(10000);
    const requests = [];
    const command = {
      program: "html",
      features: { explain: "模拟宠物" },
      cmd: "<main>draft-check-01</main>",
    };
    const call = (name, args) => ({
      tool_calls: [
        {
          index: 0,
          id: "tool" + requests.length,
          type: "function",
          function: { name, arguments: JSON.stringify(args) },
        },
      ],
    });
    await page.route("https://example.test/**", async (route) => {
      requests.push(route.request().postDataJSON());
      const n = requests.length;
      if (n === 3) return route.abort("internetdisconnected");
      const actions = [
        () =>
          call("update_plan", {
            steps: [
              { title: "配置页面", status: "completed" },
              { title: "校验页面", status: "in_progress" },
            ],
          }),
        () => call("qc_run_command", { command, validateOnly: true }),
        null,
        () => call("read_script_draft", {}),
        () =>
          call("qc_run_command", {
            useDraft: true,
            validateOnly: true,
            oldText: "draft-check-01",
            newText: "draft-check-02",
          }),
        () => ({ content: "恢复校验完成" }),
      ];
      const delta = actions[n - 1]?.() || { content: "结束" };
      await route.fulfill({
        headers: {
          "content-type": "text/event-stream",
          "access-control-allow-origin": "*",
        },
        body:
          "data: " +
          JSON.stringify({ choices: [{ delta }] }) +
          "\n\ndata: [DONE]\n\n",
      });
    });
    async function send(text) {
      const input = page.locator(".ai-assistant:visible textarea").first();
      await input.fill(text);
      await input.press("Enter");
    }
    await page.goto(origin + "/?offline");
    await page.getByRole("button", { name: "打开 AI 工作台", exact: true }).click();
    await page
      .locator(".workbench-dialog:not(.workbench-enter-active)")
      .waitFor();
    await send("宠物中断测试");
    await page
      .getByText(/Agent 执行失败/)
      .first()
      .waitFor();
    assert.equal(JSON.parse(requests[1].messages.at(-1).content).success, true);
    assert.equal(JSON.parse(requests[2].messages.at(-1).content).ok, true);
    assert.match(
      await page.locator(".task-status .summary").last().innerText(),
      /\d\d:\d\d:\d\d/
    );
    const draft = () =>
      page.evaluate(() => {
        const id=JSON.parse(localStorage.getItem("qc:doc:qca_index_management-assistant")).data.active;
        return window.qcAgentFiles.read("drafts",id,"script");
      });
    assert.equal((await draft()).cmd, command.cmd);
    assert(
      !(await page.evaluate(() =>
        Object.keys(localStorage).some(
          (k) =>
            k.startsWith("qc:doc:qca_") &&
            localStorage.getItem(k).includes("draft-check-01")
        )
      ))
    );
    const usage=()=>page.evaluate(()=>window.qcAgentFiles.usage());
    assert.equal((await usage()).checkpoints.count,1);
    assert((await usage()).traces.count>0);
    await page.reload();
    await page.getByText("宠物中断测试", { exact: true }).first().click();
    await page
      .getByText(/已找到本机脚本草稿/)
      .first()
      .waitFor();
    await send("继续");
    await page.getByText("恢复校验完成", { exact: true }).first().waitFor();
    assert(
      requests[3].tools.some((t) => t.function.name === "read_script_draft")
    );
    assert(requests[3].messages.some((m) => m.content?.includes("上一轮中断")));
    assert.equal(
      JSON.parse(requests[4].messages.at(-1).content).code,
      command.cmd
    );
    assert.equal((await draft()).cmd, "<main>draft-check-02</main>");
    assert.equal((await usage()).checkpoints.count,0);
    assert(await page.evaluate(()=>{
      const id=JSON.parse(localStorage.getItem("qc:doc:qca_index_management-assistant")).data.active;
      const messages=JSON.parse(localStorage.getItem("qc:doc:qca_"+id)).data.messages;
      return messages.filter(m=>m.task).every(m=>m.task.stats.trace.length===0 && m.task.stats.requests>0)
    }));
    console.log("计划别名、校验后断网、刷新恢复、局部修改及本机存储隔离通过");
  } finally {
    await page.close();
  }
};
