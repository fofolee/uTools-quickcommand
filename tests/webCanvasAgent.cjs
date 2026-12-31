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
      if (window !== window.top) return;
      if (localStorage.getItem("qc:store:cfg_aiConfigs")) return;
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
  await require("./webAgentCache.cjs")(await offlinePage(), origin);
  await require("./webScriptDraft.cjs")(await offlinePage(), origin);
  await require("./webAgentContext.cjs")(await offlinePage(), origin);
  let page = await offlinePage();
  async function install() {
    await page.evaluate(() => {
      delete window.callTool;
      window.askAIAgent = async ({ tools, context }, config, options) => {
        window.systemGuide = context.filter(m => m.role === "system").map(m => m.content).join("\n");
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
    const guide = await page.evaluate(() => window.systemGuide);
    assert.match(guide, /run_snippet/);
    if (await page.evaluate(() => window.toolNames.includes("edit_canvas"))) {
      assert.match(guide, /quickcomposer\.system\.os\.memory\(内存类型\)/);
      assert.match(guide, /@log 输出最终结果.*@return/);
      assert.match(guide, /axios\{url,method,/);
      assert.match(guide, /@code\[input,script\]/);
    }
    assert.match(guide, /AppleScript.*UIA/);
    assert.match(guide, /uBrowser.*CDP/);
    assert.doesNotMatch(guide, /新建流程直接 edit_canvas/);
  }
  await page.goto(origin + "/?offline#/composer");
  await page
    .locator(".palette .op")
    .filter({ hasText: "打印日志" })
    .first()
    .click();
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  await button("AI 绘制").click();
  await install();
  const probe = await page.evaluate(async () => {
    const call = window.callTool;
    const key = "cfg_web-local_profile";
    function mode(run) {
      localStorage.setItem("qc:doc:" + key, JSON.stringify({
        _id: key, data: { mcpPermissions: { write: false, run } },
      }));
    }
    mode("deny");
    const check = await call("run_canvas", { validateOnly: true });
    const denied = await call("run_canvas", {});
    mode("allow");
    const snippet = await call("run_snippet", {
      reason: "测试", program: "quickcommand", code: "console.log(2 + 3)",
    });
    const { selection } = await call("read_canvas", {});
    const update = (input) => call("edit_canvas", {
      changes: [{ action: "update", id: selection, node: { input } }],
    });
    await update({ $expr: "JSON.parse('bad')" });
    const failed = await call("run_canvas", {});
    await update("修正后");
    const fixed = await call("run_canvas", {});
    if (failed.lastNode?.id !== selection || fixed.lastNode?.inputs?.[0] !== "string")
      throw Error("缺少运行节点位置或输入类型 " + JSON.stringify(failed));
    return [check.success, denied.success, snippet.output, failed.success, fixed.output];
  });
  assert.deepEqual(probe, [true, false, [5], false, ["修正后"]]);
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
      "quickcommand.classifyAI": { input: "搜索框无响应", sections: [
        {label:"问题",match:"故障或报错"}, {label:"其他"},
      ] },
      "quickcommand.locateAI": { args: ["搜索框", "region", {x:10,y:20,width:200,height:100}] },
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
    const batch = await call("query_nodes", { ops: ["@repeat", "axios", "unknown", "axios"] });
    if (batch.length !== 3 || !batch[0].template || !batch[1].argvs || !batch[2].error)
      throw Error("批量节点定义查询异常");
    const failures = [];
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
        if (detail.kind === "task" && detail.args.some(f => f.required) && !node.args)
          node.args = detail.args.map(f => f.required
            ? f.valueType === "port" ? 9222 : f.default || "test"
            : f.default ?? { $omit: true });
        const changes = previous ? [{ action: "remove", id: previous }] : [];
        changes.push({ action: "insert", node });
        const r = await call("edit_canvas", { changes });
        previous = r.canvas[0].nodes.at(-1).id;
        const data = (await call("read_canvas", { id: previous })).canvas;
        if (JSON.stringify([detail, data]).includes("__varInputVal__"))
          failures.push(op + " 泄漏表单包装");
        const { args, argvs } = data;
        if (args || argvs) {
          try {
            await call("edit_canvas", {
              changes: [{ action: "update", id: previous, node: args ? { args } : { argvs } }],
            });
          } catch (e) {
            failures.push(op + " " + e.message.split("。").at(-1));
          }
        }
      }
      offset += page.nodes.length;
    } while (offset < page.total);
    if (failures.length) throw Error(JSON.stringify(failures));
    const rejected = [
      { op: "quickcommand.asyncSleep", args: [-1] },
      { op: "quickcommand.asyncSleep", args: ["100"] },
      { op: "quickcomposer.browser.startClient", args: [{ headless: "false" }] },
      { op: "quickcomposer.browser.activateTab", args: [{ by: "invalid" }] },
      { op: "quickcomposer.browser.switchClientByPort", args: [{ port: 9222 }] },
      { op: "quickcomposer.browser.switchClientByPort", args: [65536] },
      { op: "quickcomposer.browser.switchClientByPort" },
      { op: "axios", argvs: [] },
      { op: "axios", argvs: { timeout: "invalid" } },
      { op: "@set", input: { __varInputVal__: true } },
      { op: "@log", input: { $ref: "输入", $expr: "1" } },
    ];
    for (const node of rejected) {
      let rejectedEdit = false;
      try {
        await call("edit_canvas", { changes: [{ action: "insert", node }] });
      } catch (e) {
        rejectedEdit = e.message.includes("整批修改");
      }
      if (!rejectedEdit) throw Error("未拒绝错误参数 " + JSON.stringify(node));
    }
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
  await button("AI 绘制").click();
  await button("新对话").click();
  assert.equal(await page.locator(".ai-flow .outline .node").count(), 0);
  assert.ok(await button("运行草稿").isDisabled());
  await install();
  await page.evaluate(() =>
    window.callTool("edit_canvas", {
      changes: [{ action: "insert", node: { op: "@log", input: "仅运行草稿" } }],
    })
  );
  await button("代码").click();
  await button("运行草稿").click();
  await page.locator(".command-run-result").getByText("仅运行草稿").first().waitFor({ timeout: 5000 });
  await page.keyboard.press("Escape");
  await button("原画布").click();
  assert.equal(await page.locator(".ai-flow .outline .node").count(), 2);
  await button("草稿预览").click();
  assert.equal(await page.locator(".ai-flow .outline .node").count(), 1);
  await page.evaluate(async () => {
    const result = await window.callTool("edit_canvas", {
      changes: [
        { action: "insert", node: { op: "quickcommand.asyncSleep", args: [10000] } },
        { action: "insert", node: { op: "@log", input: "不应执行" } },
      ],
    });
    if (!result.success) throw Error(JSON.stringify(result));
  });
  await button("代码").click();
  await button("运行草稿").click();
  const current = page.locator(".ai-flow .executing .node");
  await current.waitFor({ timeout: 3000 });
  assert.match(await current.innerText(), /添加延时/);
  await page.locator(".command-run-result .stop-pill-btn").click();
  const stopped = page.locator(".ai-flow .state").getByText("已终止");
  await stopped.waitFor({ timeout: 2000 });
  await page.keyboard.press("Escape");
  // 模拟浏览器控制接口一直不返回，聊天停止仍应立即解除等待。
  await button("撤销草稿修改").click();
  await install();
  await page.evaluate(async () => {
    const result = await window.callTool("edit_canvas", {
      changes: [{
        action: "insert",
        node: {
          op: "@branch",
          sections: [
            { test: [true], nodes: [{ op: "@code", script: "await new Promise(() => {});" }] },
            { nodes: [] },
          ],
        },
      }],
    });
    if (!result.success) throw Error(JSON.stringify(result));
    window.askAIAgent = async (_, config, options) => {
      let cancelled = false;
      options.onFetch({ abort() { cancelled = true; } });
      const run = await options.executeTool("run_canvas", {});
      window.cancelledRun = { cancelled, error: run.error };
      return { cancelled };
    };
  });
  const input = page.locator(".ai-assistant textarea").first();
  await input.fill("试运行");
  await input.press("Enter");
  await current.waitFor({ timeout: 3000 });
  assert.match(await current.innerText(), /JavaScript/);
  assert.equal(await page.locator(".ai-flow .executing .route").count(), 1);
  await page.locator(".ai-assistant [aria-label=停止]").click();
  await stopped.waitFor({ timeout: 2000 });
  await page.waitForFunction(() => !!window.cancelledRun, null, { timeout: 2000 });
  assert.deepEqual(await page.evaluate(() => window.cancelledRun), {
    cancelled: true, error: "已手动终止",
  });
  await page.close();
  page = await offlinePage();
  await page.goto(origin + "/?offline");
  await page.getByRole("button", { name: "打开 AI 工作台", exact: true }).click();
  await page
    .locator(".workbench-dialog:not(.workbench-enter-active)")
    .waitFor();
  await install();
  await page.evaluate(async () => {
    const call = window.callTool;
    if (window.toolNames.includes("edit_canvas")) throw Error("首页预加载了编辑工具");
    await call("read_canvas", {});
    await call("edit_canvas", {changes:[{action:"insert",node:{op:"@log",input:"跨轮恢复"}}]});
    const cmd = "const html = `<script>const nl = '\\n';</script>`; console.log(html)";
    const command = {program:"quickcommand",features:{explain:"校验内嵌脚本"},output:"html",cmd};
    const check = await window.qcMcp.call("qc_run_command",{command,validateOnly:true});
    if (check.ok || !check.errors[0].line) throw Error("未识别换行转义错误");
    command.cmd = "console.log('<script>'+String.fromCharCode(41)+'</script>')";
    const key = "qc:doc:cfg_web-local_profile";
    localStorage.setItem(key,JSON.stringify({_id:"cfg_web-local_profile",data:{mcpPermissions:{run:"allow"}}}));
    const live = await window.qcMcp.call("qc_run_command",{command});
    if (live.ok || !live.htmlCheck?.errors?.length) throw Error("未检查动态 HTML");
    command.cmd = "console.log('<div>HTML 测试</div><script>throw Error(\"render-check\")</script>')";
    const syntaxOnly = await window.qcMcp.call("qc_run_command",{command});
    if (!syntaxOnly.ok) throw Error("未授权渲染不能执行生成页脚本");
    const rendered = await window.qcMcp.call("qc_run_command",{command,renderHtml:true});
    if (rendered.ok || !rendered.error.includes("render-check")) throw Error("生成页错误丢失 "+JSON.stringify(rendered));
    command.program="html";
    command.cmd='<script type="application/json">{}</script><script type="module">export const a = 1;</script>';
    const valid = await window.qcMcp.call("qc_run_command",{command,validateOnly:true});
    if (!valid.ok) throw Error("合法模块校验失败");
  });
  await install();
  const result = await page.evaluate(async () => {
    const call = window.callTool;
    if (window.toolNames.includes("edit_canvas")) throw Error("首页预加载了编辑工具");
    const opened = await call("read_canvas", {});
    if (!opened.guide?.includes("@repeat") || !opened.guide.includes("quickcomposer.system.os.memory")) throw Error("编排指南未按需加载");
    const restored = opened.canvas[0].nodes[0];
    if (!restored || (await call("read_canvas",{id:restored.id})).canvas.input!=="跨轮恢复")
      throw Error("首页草稿未恢复");
    await call("edit_canvas", {
      changes: [{ action: "update", id:restored.id, node: { input: "测试" } }],
    });
    const params = { name: "测试编排", icon: { type: "default" }, match_rules: [{ type: "over" }], main_push: true, output: "text" };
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
        data: { mcpPermissions: { read: true, write: true, run: "allow" } },
      })
    );
    const preview = await call("run_canvas", {});
    if (preview.output?.[0] !== "测试") throw Error("首页运行草稿失败");
    const { command } = await call("qc_create_flow_command", params);
    if (!command.features.mainPush || command.features.cmds[0].type !== "over" || command.output !== "text")
      throw Error("编排触发方式或推送设置丢失");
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
    if (window.qcAgentFiles.usage().drafts.count || Object.keys(localStorage).some(k=>k.startsWith("qc_canvas_draft:")))
      throw Error("保存成功后首页临时草稿未清理");
    return { denied: denied.ok, blocked, command, script: script.command };
  });
  // 注册的 MCP 工具只能访问自己创建的临时草稿，不能复用首页或编辑器的会话。
  const external = await page.evaluate(async () => {
    const call = window.qcMcp.call;
    const a = await call("read_canvas", {});
    const b = await call("read_canvas", {});
    if (!a.guide?.includes("quickcomposer.system.os.memory") || !a.guide.includes("AppleScript") || !a.guide.includes("qc_run_command") ||
        a.guide.includes("run_snippet")) throw Error("外部编排指南工具不匹配");
    if (!a.draftId || !b.draftId || a.draftId === b.draftId)
      throw Error("MCP 草稿未隔离");
    const draftId = a.draftId;
    const { result: batch } = await call("query_nodes", { draftId, ops: ["@set", "@log"] });
    const changes = [
      { action: "insert", node: { op: "@set", input: "测试", as: "文本" } },
      { action: "insert", node: { op: "@log", input: { $ref: "文本" } } },
    ];
    const edited = await call("edit_canvas", { draftId, changes });
    const preview = await call("run_canvas", { draftId });
    if (preview.output?.[0] !== "测试") throw Error("MCP 运行草稿失败");
    const other = await call("read_canvas", { draftId: b.draftId });
    const args = { draftId, name: "外部编排", icon: { type: "default" } };
    const created = await call("qc_create_flow_command", args);
    const duplicate = await call("qc_create_flow_command", args);
    return [
      batch.length, edited.canvas[0].nodes.length, other.canvas[0].nodes.length,
      created.command?.program, duplicate.ok,
    ];
  });
  assert.deepEqual(external, [2, 2, 0, "quickcomposer", false]);
  assert.equal(result.denied, false);
  assert.equal(result.blocked, true);
  assert.equal(result.command.program, "quickcomposer");
  assert.equal(result.command.flows[0].nodes[0].kind, "log");
  assert.equal(result.command.cmd, undefined);
  assert.equal(result.script.program, "quickcommand");
  assert.equal(result.script.flows, undefined);
  await page.close();
  page = await offlinePage();
  await page.goto(origin + "/?offline#/code");
  await page.getByRole("button", {name:"AI 助手",exact:true}).first().click();
  await install();
  assert(await page.evaluate(() => window.toolNames.includes("write_code")));
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    "画布 AI 查询并编译 " +
      count +
      " 个节点入口、编辑撤销、首页权限和两类命令隔离测试通过"
  );
};
