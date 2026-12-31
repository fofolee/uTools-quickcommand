const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  fs = require("fs");
const { origin, session } = require("../plugin/lib/webBridge");
const token = fs.readFileSync(session, "utf8");
const shots = process.env.QC_SCREENSHOTS;
async function rpc(method, auth = token, from = origin) {
  return fetch("http://127.0.0.1:18913/rpc", {
    method: "POST",
    headers: { origin: from, authorization: "Bearer " + auth },
    body: JSON.stringify({ method }),
  });
}
async function test() {
  assert.equal((await rpc("host", "invalid")).status, 403);
  assert.equal((await rpc("host", token, "http://localhost:8080")).status, 403);
  assert.equal((await rpc("utools.db.get")).status, 400);
  const blank = await rpc("scratch.get");
  assert.ok(
    blank.ok && (await blank.json()).result == null,
    "临时存储已有草稿，停止测试以避免覆盖"
  );

  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1512, height: 900 },
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type()))
      console.log(m.text().slice(0, 160));
  });
  page.on("worker", (w) =>
    console.log("worker", w.url().split("/").pop().slice(0, 75))
  );
  const click = async (s) => page.locator(s).first().click(),
    btn = async (s) =>
      page.locator("button").filter({ hasText: s }).first().click();
  try {
    await page.goto(origin + "/?scratch");
    await page.waitForSelector(".composer-canvas.editor");
    console.log(await page.locator(".editor strong").first().innerText());
    const shot = async (name) => {
      if (!shots) return;
      await page.waitForTimeout(450);
      await page.screenshot({
        path: require("path").join(shots, name + ".png"),
      });
    };
    assert.equal(await page.evaluate(() => qcWeb.host.windowType), "detach");
    assert.match(
      await page.evaluate(() =>
        qcWeb.call("quickcommand.markdownParse", "**OK**")
      ),
      /<strong>OK<\/strong>/
    );
    assert.equal(
      await page.evaluate(() =>
        qcWeb.call("quickcomposer.data.string.trim", " 测试 ")
      ),
      "测试"
    );
    await btn("设置变量");
    await page.getByLabel("变量值", { exact: true }).fill("上游");
    await btn("添加下一步");
    await page
      .locator(".palette .op")
      .filter({ hasText: "显示消息" })
      .first()
      .click();
    await page.getByLabel("消息内容来源", { exact: true }).waitFor();
    await click(".top .primary");
    await page.getByText('["上游"]', { exact: true }).waitFor();
    await click('.config [aria-label="停用节点"]');
    await click(".top .primary");
    await page.getByText("[]", { exact: true }).waitFor();
    await click('.config [aria-label="恢复节点"]');
    await click('.config [aria-label="删除节点"]');
    await click('[aria-label="撤销结构操作"]');
    await click(".top .primary");
    await page.getByText('["上游"]', { exact: true }).waitFor();
    await page.reload();
    const groups = page.locator(".examples section");
    await groups.first().waitFor();
    assert.equal(await groups.count(), 3);
    for (const group of await groups.all()) {
      const items = group.locator('button[aria-label^="试用"]');
      assert.equal(await items.count(), 2);
      const toggle = group.locator(".example-toggle");
      if (await toggle.count()) {
        await toggle.click();
        assert.ok((await items.count()) > 2);
        await toggle.click();
        assert.equal(await items.count(), 2);
      }
    }
    await click('[aria-label="试用逻辑控制"]');
    const run = async () => {
      await click(".top .primary");
      await page.waitForFunction(
        () => document.querySelector("output").textContent !== "运行中"
      );
      console.log("result", await page.locator("output").innerText());
    };
    const save = async () => {
      await btn("保存");
      await page.getByText("已保存到插件临时存储", { exact: true }).waitFor();
      const data = await page.evaluate(() =>
        qcWeb.call("scratch.get").then((c) => c.flows)
      );
      await page.reload();
      await page.waitForSelector(".composer-canvas.editor");
      return data;
    };
    const check = async (expected) => {
      await run();
      assert.deepEqual(
        JSON.parse(await page.locator("output").innerText()),
        expected
      );
    };
    const edit = async (source, json = false) => {
      await btn("代码与导入");
      await page.waitForSelector(".transfer .monaco-editor[data-uri]");
      if (json) await btn("流程 JSON");
      await page.waitForSelector(".transfer .monaco-editor[data-uri]");
      await page.locator(".transfer .view-lines").waitFor();
      await click(".transfer .view-lines");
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
      if (json && source.length < 5000) await shot("json");
      else if (source.includes("ubrowser")) await shot("js");
      await btn("应用到画布");
      await page
        .locator(".transfer")
        .waitFor({ state: "hidden", timeout: 12000 });
    };
    await page.locator("article").filter({hasText:"输入四行成绩"}).locator("strong").click();
    await page.locator(".config .monaco-editor").waitFor();
    await page.getByText("格式化 JSON").click();
    await click('[aria-label="关闭设置"]');
    await btn("全览");
    await page.waitForTimeout(450);
    await run();
    await shot("canvas");
    await btn("折叠");
    await btn("竖版");
    await save();
    await check([["85 分 · 通过", "格式错误，请检查本行 JSON", "48 分 · 继续练习", "60 分 · 通过"]]);
    await btn("展开");
    await btn("横版");
    const legacy = {
      program: "quickcomposer",
      flows: [
        {
          id: "main",
          name: "main",
          label: "主流程",
          customVariables: [],
          commands: [
            {
              value: "quickcomposer.data.string.reverse",
              subCommand: "quickcomposer.data.string.trim",
              argvs: [
                { __varInputVal__: true, isString: true, value: "  苏州  " },
                "both",
              ],
              outputVariable: { name: "city" },
            },
            {
              chainId: "a",
              commandType: "if",
              argvs: { condition: "city==='苏州'" },
            },
            {
              value: "console.log",
              argvs: [
                { __varInputVal__: true, isString: false, value: "city" },
              ],
            },
            { chainId: "a", commandType: "else" },
            {
              value: "return",
              argvs: {
                returnValue: {
                  __varInputVal__: true,
                  isString: false,
                  value: "",
                },
              },
            },
            { chainId: "a", commandType: "end" },
          ],
        },
      ],
    };
    await edit(JSON.stringify(legacy), true);
    await check(["苏州"]);
    await click("article:not(.start) strong");
    await page.getByLabel("原始文本", { exact: true }).fill("  苏州 ");
    await page.getByLabel("节点说明").fill("去掉城市两端空格");
    let doc = await save();
    assert.equal(doc[0].nodes[0].inputs[0].value, "  苏州 ");
    assert.equal(doc[0].nodes[0].note, "去掉城市两端空格");
    await check(["苏州"]);
    await shot("legacy");
    const source = [
      ...Array.from(
        { length: 11 },
        (_, i) =>
          "async function step" +
          i +
          "(x){return " +
          (i === 10 ? "x+1" : "await step" + (i + 1) + "(x+1)") +
          "}"
      ),
      "async function main(){",
      'let raw=quickcomposer.data.string.trim(" 3,0,-1,6,bad,9,12 ");',
      'let rows=quickcomposer.data.string.split(raw,",");',
      "let total=0;let done=0;",
      'for(let [i,v] of rows.entries()){try{let n=Number(v);if(!Number.isFinite(n)){throw Error("非法")}if(n<0){continue}switch(n){case 0:console.log("零");break;case 12:break;default:total+=await step0(n);console.log(total)}if(n===9){break}}catch(e){console.log(e.message)}finally{done++}}',
      "console.log(done);console.log(total);}",
      "main()",
    ].join("\n");
    await edit(source);
    await check([14, "零", 31, "非法", 51, 6, 51]);
    doc = await save();
    assert.equal(doc.length, 12);
    assert.equal(doc[0].nodes[0].note, undefined);
    await check([14, "零", 31, "非法", 51, 6, 51]);
    await btn("全览");
    await shot("complex");
    await btn("流程管理");
    await shot("manager");
    console.log(await page.locator(".manager > header").innerText());
    await page
      .locator(".manager nav button")
      .filter({ hasText: "step0" })
      .first()
      .click();
    assert.ok(await page.locator(".manager aside button.danger").isDisabled());
    assert.ok(
      await page
        .locator(".manager aside label")
        .filter({ hasText: "函数标识" })
        .locator("input")
        .isDisabled()
    );
    await shot("linked");
    await click(".manager [aria-label=关闭]");
    const web =
      'let city="苏州";let response=await utools.ubrowser.goto("http://127.0.0.1:18912/fixture.html").wait("#city").value("#city",city).check("#agree",true)' +
      '.click("#add")'.repeat(12) +
      '.click("#submit").run();console.log(response[0])';
    await edit(web);
    await check(["苏州-12"]);
    doc = await save();
    assert.equal(doc[0].nodes[0].settings.argvs.operations.length, 16);
    await check(["苏州-12"]);
    await click("article:not(.start) strong");
    const steps = page.locator(".ubrowser-operations .step-title");
    await steps.last().waitFor();
    assert.equal(await steps.count(), 16);
    await steps.last().click();
    await shot("browser");
    await save();
    await check(["苏州-12"]);
    await shot("reopened");

    const large = [
      {
        version: 2,
        id: "main",
        label: "主流程",
        name: "main",
        params: [],
        locals: [],
        nodes: Array.from({ length: 180 }, (_, i) => ({
          kind: "log",
          id: "log" + i,
          label: "显示消息",
          input: { type: "literal", value: "长文本".repeat(270) },
        })),
      },
    ];
    await edit(JSON.stringify(large), true);
    for (let i = 0; i < 2; i++) {
      await btn("代码与导入");
      await btn("流程 JSON");
      await page.locator(".transfer .monaco-editor[data-uri]").waitFor();
      await page
        .locator(".transfer button")
        .filter({ hasText: "JavaScript" })
        .click();
      await page.locator(".transfer .monaco-editor[data-uri]").waitFor();
      await page
        .locator(".transfer .view-lines")
        .getByText("function", { exact: true })
        .first()
        .waitFor();
      if (!i) await shot("large");
      await click(".transfer [aria-label=关闭]");
      await page.locator(".transfer").waitFor({ state: "hidden" });
    }
    assert.deepEqual(errors, []);
    console.log(
      "画布编辑、历史命令、插件存储、12 个流程、真实网页点击和大流程预览通过"
    );
  } finally {
    await browser.close();
    const cleared = await rpc("scratch.remove");
    assert.equal((await cleared.json()).result, true, "插件临时存储清理失败");
  }
}
test().catch((e) => {
  console.error(e.message.replaceAll(token, "[session]"));
  process.exitCode = 1;
});
