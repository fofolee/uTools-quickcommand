const assert = require("node:assert/strict");

// Exercise the real tool handlers without sending a prompt or touching native storage.
module.exports = async function checkCanvasAgent(browser, origin) {
  const errors = [];
  async function offlinePage() {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 840 },
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem(
        "qc:store:cfg_aiConfigs",
        JSON.stringify([
          {
            id: "mock",
            model: "mock",
            apiType: "openai",
            apiUrl: "https://example.test/v1",
          },
        ])
      );
    });
    return page;
  }
  let page = await offlinePage();
  async function install() {
    await page.evaluate(() => {
      window.askAIAgent = async ({ tools }, config, options) => {
        window.toolNames = tools.map((t) => t.function.name);
        window.callTool = options.executeTool;
        options.onStream("测试助手已就绪");
        return { success: true };
      };
    });
    const input = page.locator(".ai-assistant textarea").first();
    await input.fill("编辑画布");
    await input.press("Enter");
    await page.waitForFunction(() => !!window.callTool, null, {
      timeout: 5000,
    });
  }
  await page.goto(origin + "/?offline#/composer");
  await page
    .locator(".palette .op")
    .filter({ hasText: "显示消息" })
    .first()
    .click();
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  await button("AI 绘制").click();
  await install();
  const count = await page.evaluate(async () => {
    const call = window.callTool;
    if (
      window.toolNames.includes("write_code") ||
      window.toolNames.includes("qc_create_command")
    )
      throw Error("画布工具越界");
    // Compile each entry in isolation. Fill required inputs and place loop-only
    // controls inside a loop. No generated code is executed.
    const samples = {
      "quickcomposer.data.regexTransform": {
        argvs: { regexValue: "a", textValue: "ab" },
      },
      "quickcomposer.system.exec": { argvs: { command: "echo hello" } },
      "quickcomposer.simulate.keyboardTap": { argvs: { mainKey: "a" } },
      "quickcomposer.simulate.keySequence": {
        argvs: { sequence: [{ mainKey: "a", modifiers: {} }] },
      },
      "quickcomposer.file.operation": {
        argvs: { filePath: "/tmp/test", content: "hello" },
      },
      "quickcommand.askAI": { argvs: { content: { prompt: "hi" } } },
      "quickcommand.runCode": {
        argvs: { language: "python", code: "print('hello')", args: ["test"] },
      },
      ubrowser: {
        argvs: {
          goto: { url: "https://example.org" },
          operations: [{ value: "click", args: ["#test"] }],
        },
      },
      "quickcomposer.invoke": { args: ["test"] },
      "quickcomposer.data.object.merge": { args: [{ x: 1 }, [{ y: 2 }]] },
      "quickcomposer.data.buffer.concat": { args: [[]] },
    };
    let previous;
    let offset = 0,
      page;
    do {
      page = await call("query_nodes", { offset });
      for (const { op } of page.nodes) {
        const detail = await call("query_nodes", { op });
        if (detail.op !== op) throw Error("查询定义失败 " + op);
        const node = ["@break", "@continue"].includes(op)
          ? { op: "@repeat", sections: [{ nodes: [{ op }] }] }
          : { op, ...samples[op.split("::")[0]] };
        const changes = previous ? [{ action: "remove", id: previous }] : [];
        changes.push({ action: "insert", node });
        const r = await call("edit_canvas", { changes });
        previous = r.canvas[0].nodes.at(-1).id;
      }
      offset += page.nodes.length;
    } while (offset < page.total);
    await call("edit_canvas", {
      changes: [{ action: "remove", id: previous }],
    });
    const { selection } = await call("read_canvas", {});
    await call("edit_canvas", {
      changes: [
        {
          action: "insert",
          index: 0,
          node: {
            op: "axios",
            as: "响应",
            argvs: { url: "https://example.org", method: "GET" },
          },
        },
        {
          action: "update",
          id: selection,
          node: { input: { $ref: "响应", path: "status" } },
        },
      ],
    });
    await call("edit_canvas", {
      changes: [{ action: "update", id: selection, node: { input: "修改后" } }],
    });
    return offset;
  });
  await button("撤销草稿修改").click();
  await button("代码").click();
  const source = await page.locator(".ai-flow pre").last().innerText();
  assert.match(source, /await axios.get/);
  assert.match(source, /console.log\(result1.status\)/);
  await button("应用到画布").click();
  await button("撤销结构操作").click();
  await button("重做").click();
  await page.close();
  page = await offlinePage();
  await page.goto(origin + "/?offline");
  await page.getByText("做一个网络测速工具").first().click();
  await page
    .locator(".workbench-dialog:not(.workbench-enter-active)")
    .waitFor();
  await install();
  const result = await page.evaluate(async () => {
    const call = window.callTool;
    await call("edit_canvas", {
      changes: [{ action: "insert", node: { op: "@log", input: "测试" } }],
    });
    const params = { name: "测试编排", icon: { type: "default" } };
    const key = "cfg_web-local_profile";
    localStorage.setItem(
      "qc:doc:" + key,
      JSON.stringify({ _id: key, data: { mcpPermissions: { write: false } } })
    );
    const denied = await call("qc_create_flow_command", params);
    localStorage.setItem(
      "qc:doc:" + key,
      JSON.stringify({
        _id: key,
        data: { mcpPermissions: { read: true, write: true } },
      })
    );
    const { command } = await call("qc_create_flow_command", params);
    let blocked = false;
    try {
      await call("qc_create_command", { command, icon: params.icon });
    } catch {
      blocked = true;
    }
    const script = await call("qc_create_command", {
      command: {
        program: "quickcommand",
        cmd: "console.log(1)",
        features: { explain: "测试脚本" },
      },
      icon: params.icon,
    });
    return { denied: denied.ok, blocked, command, script: script.command };
  });
  assert.equal(result.denied, false);
  assert.equal(result.blocked, true);
  assert.equal(result.command.program, "quickcomposer");
  assert.equal(result.command.flows[0].nodes[0].kind, "log");
  assert.equal(result.command.cmd, undefined);
  assert.equal(result.script.program, "quickcommand");
  assert.equal(result.script.flows, undefined);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    "画布 AI 查询并编译 " +
      count +
      " 个节点入口、编辑撤销、首页权限和两类命令隔离测试通过"
  );
};
