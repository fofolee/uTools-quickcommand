const assert = require("node:assert/strict");
const http = require("http");
const { chromium } = require("playwright-core");
const { origin } = require("../plugin/lib/webBridge");
const token = require("crypto").randomBytes(48).toString("hex");
const counter = {
  n: 0,
  add(n) {
    this.n += n;
    return this;
  },
  async read() {
    return this.n;
  },
  same(other) {
    return this === other;
  },
  async fail() {
    throw Error("异步错误");
  },
  notify(callback) {
    setTimeout(() => callback(this.n), 20);
  },
  bytes() {
    return Buffer.from("测试");
  },
  echo(x) {
    return x;
  },
};
const roots = {
  utools: {
    dbStorage: {
      getItem: (key) => (key === "future-setting" ? { enabled: true } : null),
    },
    getAppVersion: () => "8.1.1",
    getWindowType: () => "detach",
    hideMainWindowTypeString: (text) => text,
    hideMainWindowPasteFile: (files) => files,
    hideMainWindowPasteImage: (bytes) => bytes,
    hideMainWindowPasteText: (text) => text,
    onScheduleTrigger: (cb) => cb({ code: "test-only" }),
    get demo() {
      return counter;
    },
  },
  quickcommand: { counter: () => counter },
  quickcomposer: {
    data: require("../plugin/lib/quickcomposer/data"),
    math: require("../plugin/lib/quickcomposer/math"),
  },
};
const { exportsOf } = require("../plugin/lib/webBridge/preload");
const testWindow = {
  existingBrowserMethod() {},
  newPluginMethod: (value) => value + 1,
};
const exportsForPage = exportsOf(testWindow, ["newPluginMethod"]);
assert.equal("existingBrowserMethod" in exportsForPage, false);
exportsForPage.webNative = {
  agentRound(messages, tools, config, target) {
    return require("../plugin/lib/webBridge/agentStream")(
      async (_, __, model, signal, push) => {
        push("宿主");
        return { content: "宿主", toolCalls: [], usage: { prompt_tokens: 4 } };
      },
      new AbortController(), messages, tools, config, target
    ).reader;
  },
  async runCommand(command) {
    return { ok: true, output: [command.program] };
  },
};
const registry = new Map(
  require("../plugin/lib/webBridge/objects")(roots, () => ({
    api: exportsForPage,
  }))
);
registry.set("api.inventory", () =>
  require("../plugin/lib/webBridge/inventory")(roots)
);
registry.set("host", () => ({
  platform: "darwin",
  version: "8.1.1",
  windowType: "detach",
}));
registry.set("commands.snapshot", () => ({ docs: [], enabled: [] }));
registry.set("system.snapshot", () => null);
registry.set("displays.snapshot", () => null);
const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  if (req.headers.authorization !== "Bearer " + token)
    return res.writeHead(403).end();
  let body = "";
  for await (const chunk of req) body += chunk;
  const { method, args } = JSON.parse(body);
  try {
    const result = await registry.get(method)(...args);
    res.end(JSON.stringify({ result }));
  } catch (e) {
    res.writeHead(400).end(JSON.stringify({ error: e.message }));
  }
});
async function checkSession() {
  const create = require("../scripts/web/server/session.cjs");
  const headers = {
    host: new URL(origin).host,
    origin,
    "sec-fetch-site": "same-origin",
    "x-qc-session": "1",
  };
  const request = async (handle, changes = {}, url = "/__qc/session") => {
    let status = 200,
      body;
    await handle(
      {
        method: "POST",
        url,
        socket: { remoteAddress: "127.0.0.1" },
        headers: { ...headers, ...changes },
      },
      {
        setHeader() {},
        writeHead(code) {
          status = code;
          return this;
        },
        end(data) {
          body = JSON.parse(data);
        },
      }
    );
    return { status, body };
  };
  const verified = create(origin, token, async () => true);
  const grant = await request(verified);
  assert.equal(grant.status, 200);
  assert.notEqual(grant.body.binding, token);
  assert.equal(
    (await request(verified, { origin: "https://example.org" })).status,
    403
  );
  assert.equal(
    (await request(verified, { "sec-fetch-site": "cross-site" })).status,
    403
  );
  assert.equal(
    (await request(create(origin, token, async () => false))).status,
    403
  );
  const restarted = create(origin, token, async () => true);
  assert.equal(
    (
      await request(
        restarted,
        { authorization: "Bearer " + grant.body.binding },
        "/__qc/rpc"
      )
    ).status,
    403
  );
  console.log("跨站、不同用户和过期会话拒绝测试通过");
}
async function checkExamples(browser) {
  const page = await browser.newPage({ viewport: { width: 1460, height: 860 } });
  try {
    const open = async (title) => {
      await page.goto(origin + "/?offline&canvas");
      await page.waitForSelector(".examples");
      for (const toggle of await page.locator(".example-toggle").all())
        await toggle.click();
      await page.getByLabel("试用" + title, { exact: true }).click();
    };
    await page.goto(origin + "/?offline&canvas");
    for (const [name, count] of Object.entries({
      "浏览器自动化": 5, "数据处理": 3, "图片处理": 3, "视频处理": 3,
      "键盘与鼠标": 2, "消息与交互": 3, "uTools": 4, "屏幕与图像识别": 2,
    })) {
      const category = page.locator(".palette button.category").filter({ hasText: name });
      await category.click();
      const titles = await page.locator(".palette-section").allTextContents();
      assert.equal(titles.length, count, name);
      assert.equal(new Set(titles).size, count, name);
      await category.click();
    }
    await page.getByLabel("搜索节点").fill("消息与确认");
    await page.locator(".palette .op").first().waitFor();
    assert.equal(await page.locator(".palette-section").count(), 0);
    await page.getByLabel("搜索节点").fill("添加延时");
    await page.locator(".op").first().click();
    const run = page.locator(".top .primary");
    await run.click();
    assert.match(await run.innerText(), /停止/);
    await run.click();
    assert.match(await run.innerText(), /运行/);
    assert.equal(await page.locator("output").innerText(), "已停止");
    await open("B 站视频评论 AI 分析（CDP）");
    const block = (name) => page.locator(".vue-flow__node-block article").filter({ hasText: name }).first();
    const guard = block("异常处理");
    await guard.hover();
    assert.equal(await page.locator(".vue-flow__node-join").count(), 0);
    const tools = await guard.locator(".tools").boundingBox();
    const add = await guard.locator(".after-control").boundingBox();
    assert.ok(tools.x + tools.width <= add.x || tools.y + tools.height <= add.y);
    const first = block("搜索关键词");
    const before = await first.boundingBox();
    await page.mouse.move(before.x + 15, before.y + 18);
    await page.mouse.down();
    await page.mouse.move(before.x + 55, before.y + 74, { steps: 10 });
    await page.mouse.up();
    await page.waitForFunction((x) =>
      document.querySelector(".vue-flow__node-block article").getBoundingClientRect().x > x + 35,
      before.x);
    await page.locator(".dock button").filter({ hasText: "积木视图" }).click();
    await page.getByLabel("定位清理回答首尾空白").click();
    await page.locator(".config .category-path").waitFor();
    await page.waitForFunction(() => {
      const selected = document.querySelector(".field article.active");
      const r = selected?.getBoundingClientRect();
      const field = document.querySelector(".field").getBoundingClientRect();
      return r && r.top >= field.top && r.bottom <= field.bottom && r.right <= field.right;
    });
    await open("逻辑控制");
    await page.locator(".loop-frame").waitFor();
    await page.locator(".dock button").filter({ hasText: "积木视图" }).click();
    const tree = page.locator(".outline.editable");
    assert.equal(await tree.locator(".step").count(), 7);
    assert.equal(await tree.locator(".node .branches .exit").count(), 5);
    const compact = tree.locator("header button").filter({hasText:"紧凑模式"});
    const row = tree.locator(".node").first();
    const height = (await row.boundingBox()).height;
    await compact.click();
    assert.ok((await row.boundingBox()).height < height);
    const locate = row.locator(".locate");
    const left = (await locate.boundingBox()).x;
    await row.hover();
    await row.getByLabel("运行节点").waitFor();
    assert.equal((await locate.boundingBox()).x, left);
    assert.ok((await row.getByLabel("更多操作").boundingBox()).x < left);
    assert.ok((await row.locator(".tools > button").last().boundingBox()).x > left);
    await tree.getByLabel("返回画布").click();
    await page.locator(".field.dense .loop-frame").waitFor();
    await page.locator(".dock button").filter({ hasText: "紧凑模式" }).click();
    await page.locator(".dock button").filter({ hasText: "积木视图" }).click();
    await tree.getByLabel("折叠逐行处理，收集评语").click();
    assert.equal(await tree.locator(".row-name").count(), 3);
    await tree.getByLabel("展开逐行处理，收集评语").click();
    await tree.getByLabel("在捕获中添加").click();
    await page.locator(".palette.popup .op").filter({hasText:"打印日志"}).first().click();
    await page.getByLabel("关闭设置").click();
    assert.equal(await tree.locator(".row-name").count(), 8);
    await tree.locator(".grip").nth(6).dragTo(tree.locator(".step").first());
    await page.waitForFunction(() => document.querySelectorAll(".editable .row-name")[1]?.textContent === "打印日志");
    await page.getByLabel("撤销结构操作").click();
    await tree.locator(".node").nth(6).hover();
    await tree.locator(".node").nth(6).getByLabel("删除节点").click();
    assert.equal(await tree.locator(".row-name").count(), 7);
    await tree.locator(".row-name").first().click();
    await page.locator(".config .monaco-editor[data-uri]").waitFor();
    await tree.getByLabel("返回画布").click();
    await page.locator(".loop-frame").waitFor();
    await page.locator(".config .monaco-editor .view-line").nth(5).waitFor();
    await page.getByText("格式化 JSON").click();
    assert.equal(await page.locator(".config .category-path").innerText(), "基础 › 设置变量");
    await open("网页爬虫");
    await block("获取书店首页").locator("strong").click();
    const method = await page.locator(".method-field .q-field__control").boundingBox();
    const address = await page.locator(".method-field + .col input").first().boundingBox();
    assert.ok(Math.abs(method.y + method.height / 2 - address.y - address.height / 2) < 3);
    await page.goto(origin + "/?offline&canvas");
    await page.waitForSelector(".examples");
    if (await page.getByLabel("试用微信公众号搜索").count()) {
      await open("微信公众号搜索");
      await page.evaluate(() => {
        window.quickcomposer = { macos: { tools: {
          listApplications: async () => [
            { name: "演示应用", id: "com.example.app", running: false },
          ],
          listElements: async () => [
            { id: 0, parent: -1, kind: "AXWindow", name: "演示窗口" },
            { id: 1, parent: 0, kind: "AXGroup", name: "表单" },
            { id: 2, parent: 1, kind: "AXTextArea", name: "", input: true, index: 1, inputIndex: 1 },
            { id: 3, parent: 1, kind: "AXTextField", name: "", input: true, index: 1, inputIndex: 2 },
            { id: 4, parent: 0, kind: "AXButton", name: "保存", index: 1 },
            { id: 5, parent: 1, kind: "AXButton", name: "取消", index: 1 },
            { id: 6, parent: 1, kind: "AXTextArea", name: "动态建议", input: true, inputIndex: 3, locator: "@dom:search", inputLocatorIndex: 1 },
          ],
        } } };
      });
      const config = page.locator(".config");
      await block("启动或激活微信").locator("strong").click();
      await config.getByLabel("选择应用", { exact: true }).click();
      await page.getByLabel("搜索应用").fill("example");
      await page.getByRole("option", { name: /演示应用/ }).click();
      assert.equal(await config.getByLabel("目标应用", { exact: true }).inputValue(), "com.example.app");
      await config.getByLabel("关闭设置").click();
      await page.locator(".dock button").filter({ hasText: "积木视图" }).click();
      await page.getByLabel("定位点击搜索按钮").click();
      await config.getByText("高级设置", {exact:false}).first().click();
      const move = config.locator('.switcher[aria-label^="仅移动鼠标"]');
      assert.match(await move.locator(".on").innerText(), /关闭/);
      await move.getByText("开启").click();
      assert.match(await move.locator(".on").innerText(), /开启/);
      await config.getByLabel("关闭设置").click();
      await page.locator(".dock button").filter({ hasText: "积木视图" }).click();
      await page.getByLabel("定位填写搜一搜输入框").click();
      await config.getByText("浏览窗口元素", { exact: true }).click();
      await config.getByText("查看层级").click();
      await config.getByText("下钻 ›").click();
      await config.getByText("上一级").click();
      await config.getByLabel("枚举元素类型", {exact:true}).click();
      await page.getByRole("option", { name: /按钮.*2/ }).click();
      assert.equal(await config.locator(".element").count(), 2);
      await config.getByLabel("枚举元素类型", {exact:true}).click();
      await page.getByRole("option", { name: /全部输入框/ }).click();
      await config.getByLabel("搜索窗口控件").fill("AXTextField");
      await config.locator(".element").click();
      await config.getByText(/已拾取/).waitFor();
      await config.getByText("高级设置", {exact:false}).first().click();
      assert.equal(await config.getByLabel("匹配序号", { exact: true }).inputValue(), "2");
      await config.getByText("浏览窗口元素", { exact: true }).click();
      await config.getByLabel("搜索窗口控件").fill("@dom:search");
      await config.locator(".element").click();
      await config.getByText(/已拾取.*@dom:search/).waitFor();
      assert.equal(await config.getByLabel("输入框名称", { exact: true }).inputValue(), "@dom:search");
      assert.equal(await config.getByLabel("匹配序号", { exact: true }).inputValue(), "1");
      console.log("应用选取、控件下钻、搜索、无名称输入框及网页 ID 回填通过");
    }
    console.log("示例拖动、悬浮操作、积木视图定位、JSON 编辑和 HTTP 对齐通过");
  } finally {
    await page.close();
  }
}

async function checkMissingText(browser) {
  const page = await browser.newPage({ viewport: { width: 1300, height: 800 } });
  try {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "platform", { value: "MacIntel" })
    );
    await page.goto(origin + "/?offline&canvas");
    await page.waitForSelector(".examples");
    await page.evaluate(() => {
      window.workflowRecorder = {
        start(fn, end) {
          fn({ kind: "text", app: "fixture", selector: "field1", value: "", missing: true });
          return () => end();
        },
      };
    });
    await page.locator(".canvas-action[aria-pressed]").click();
    await page.getByText("开始录制").click();
    await page.getByText("停止录制", { exact: true }).click();
    await page.getByText(/有 1 处文字未读到/).waitFor();
    await page.getByText("回放", { exact: true }).click();
    await page.getByText(/请填写输入文字/).waitFor();
    await page.getByText("追加到当前流程").click();
    await page.locator(".vue-flow__node-block").getByText("待补填 · 输入文字").first().waitFor();
    console.log("未读到的输入保留空节点、回放前提示及追加画布通过");
  } finally {
    await page.close();
  }
}

async function checkNotes(browser) {
  const page = await browser.newPage({ viewport: { width: 1420, height: 820 } });
  try {
    await page.goto(origin + "/?offline&canvas");
    await page.getByLabel("试用逻辑控制").click();
    await page.locator(".loop-frame").waitFor();
    assert.equal(await page.locator(".vue-flow__node-lane").count(), 0);
    await page.getByLabel("在否则中添加").click();
    await page.locator(".palette.popup .op").filter({hasText:"打印日志"}).first().click();
    await page.getByLabel("关闭设置").click();
    await page.getByLabel("撤销结构操作").click();
    const toggle = (name) => page.locator(".dock button, .outline header button")
      .filter({hasText: name}).click();
    await toggle("全览");
    await page.waitForTimeout(450);
    const edges = page.locator(".vue-flow__edge");
    const count = await edges.count();
    const fields = page.getByLabel("备注内容");
    for (const text of ["第一张", "第二张"]) {
      await page.getByLabel("添加备注").click();
      await fields.last().fill(text);
    }
    assert.equal(await fields.count(), 2);
    assert.equal(await edges.count(), count);
    const first = page.locator(".flow-note").first();
    const before = await first.boundingBox();
    await page.mouse.move(before.x+25,before.y+10);
    await page.mouse.down();
    await page.mouse.move(before.x-65,before.y+42,{steps:10});
    await page.mouse.up();
    assert.ok((await first.boundingBox()).x < before.x-60);
    await page.locator(".top button").filter({ hasText: "保存" }).click();
    await page.getByText("已保存到此浏览器", {exact:true}).waitFor();
    await page.reload();
    await fields.last().waitFor();
    assert.deepEqual(await fields.evaluateAll(items=>items.map(n=>n.value)), ["第一张","第二张"]);
    await page.locator(".top .primary").click();
    await page.waitForFunction(() => document.querySelector("output").textContent.includes("85 分"));
    await toggle("积木视图");
    await page.getByLabel("删除备注").first().click();
    assert.equal(await fields.first().inputValue(),"第二张");
    await page.getByLabel("撤销结构操作").click();
    await toggle("返回画布");
    await fields.first().waitFor();
    assert.equal(await fields.count(), 2);
    console.log("分支内添加、独立备注拖动、保存重开、跨视图删除和撤销通过");
  } finally {
    await page.close();
  }
}

async function checkCanvas(browser) {
  const page = await browser.newPage({
    viewport: { width: 1512, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(origin + "/canvas?offline");
  await page.getByLabel("搜索节点").fill("ubrowser");
  // Use only the offline in-memory filesystem. No native dialog is present.
  const copied = await page.evaluate(async () => {
    const filePath = "/temp/source.txt";
    const newPath = "/temp/target.txt";
    const { operation } = quickcomposer.file;
    await operation({
      operation: "write",
      filePath,
      content: "测试",
      encoding: "utf8",
    });
    await operation({
      operation: "transfer",
      transferOperation: "copy",
      filePath,
      newPath,
    });
    return operation({
      operation: "read",
      filePath: newPath,
      encoding: "utf8",
    });
  });
  assert.equal(copied, "测试");
  const label = "uBrowser 控制";
  await page
    .locator(".palette .op")
    .filter({ hasText: label })
    .dragTo(page.locator("section.field"), {
      targetPosition: { x: 370, y: 325 },
    });
  const node = page.locator(".vue-flow__node-block");
  await node.waitFor();
  const input = page.getByLabel("网址", { exact: true });
  const url = "https://example.com/composer-test";
  await input.fill(url);
  const editor = page.locator(".ubrowser-editor");
  await editor.getByRole("button", { name: "点击", exact: true }).click();
  const selector = editor.getByLabel("元素选择器", { exact: true });
  await selector.fill("#login");
  await editor.getByLabel("复制此步", { exact: true }).click();
  await selector.fill("#submit");
  await editor.getByLabel("上移", { exact: true }).click();
  await editor.getByLabel("在此步后插入").click();
  const search = page.getByLabel("搜索网页操作");
  await search.fill("等待时间");
  await search.press("Enter");
  await editor.locator(".step-body input[type=number]").fill("450");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await page.getByText("已保存到此浏览器").waitFor();
  await page.reload();
  await node.click();
  assert.equal(await input.inputValue(), url);
  assert.deepEqual(
    await editor.locator(".step-title .preview").allTextContents(),
    ["#submit", "450 毫秒", "#login"]
  );
  const name = node.locator("strong");
  const start = await name.boundingBox();
  await page.mouse.move(start.x + 8, start.y + 8);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, start.y + 68, { steps: 12 });
  await page.mouse.up();
  assert.ok((await name.boundingBox()).y > start.y + 40);
  await node.getByLabel("编辑名称").click();
  const rename = node.getByLabel("节点名称");
  await rename.fill(label + "测试");
  await rename.press("Enter");
  assert.equal(await name.textContent(), label + "测试");
  assert.deepEqual(errors, []);
  await page.close();
  console.log("独立画布拖入节点、编辑参数、保存并重开通过");
}

async function checkWelcomeLayout(page, container, first, last) {
  const original = page.viewportSize();
  await page.setViewportSize({ width: 1920, height: 899 });
  const top = (await container.locator(first).first().boundingBox()).y;
  const end = await container.locator(last).last().boundingBox();
  const center = (top + end.y + end.height) / 2;
  assert.ok(center > 899 * 0.44 && center < 899 * 0.52, first);
  if (first === ".hero") {
    const composer = await container.locator(".composer").boundingBox();
    assert.ok(composer.width >= 740 && composer.width <= 820);
  }
  await page.setViewportSize({ width: 800, height: 260 });
  assert.ok((await container.locator(first).first().boundingBox()).y >= 0);
  await container.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const bottom = await container.locator(last).last().boundingBox();
  assert.ok(bottom.y + bottom.height <= 261, last);
  await page.setViewportSize(original);
  const smallTop = (await container.locator(first).first().boundingBox()).y;
  const smallEnd = await container.locator(last).last().boundingBox();
  const smallBottom = original.height - smallEnd.y - smallEnd.height;
  // 加上宿主搜索栏后，内容应在完整窗口中居中。
  assert.ok(Math.abs(smallTop + 55 - smallBottom) < 12, first);
  assert.ok(
    await container.evaluate((el) => el.scrollHeight <= el.clientHeight)
  );
}

async function checkStartPage(browser) {
  const page = await browser.newPage({ viewport: { width: 800, height: 550 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin + "/?offline");
  const start = page.locator(".start-page");
  await start.waitFor();
  await page.reload();
  await start.waitFor();
  assert.equal(await page.locator(".start-entry .q-icon svg path").count(), 1);
  assert.ok(await page.evaluate(() => {
    const map = document.querySelector("#q-app").__vue_app__.config.globalProperties.$q.iconMapFn;
    return map("delete").icon === map("delete_outline").icon &&
      map("auto_awesome").icon === map("smart_toy").icon &&
      map("push_pin").icon !== map("push_pin_outline").icon &&
      map("img:custom.png") === undefined;
  }));
  assert.equal(await start.locator(".path").count(), 3);
  assert.equal(await start.locator(".link").count(), 3);
  assert.equal(await start.locator(".title svg").count(), 3);
  assert.ok(
    await start.evaluate((el) =>
      [...el.querySelectorAll(".intro, .links, .ask")].every(
        (row) => row.scrollWidth <= row.clientWidth + 1
      )
    )
  );
  assert.equal(await page.locator(".footer-bar").isVisible(), false);
  await checkWelcomeLayout(page, start, "header", ".path");
  await start.getByText("今天想创造什么？").waitFor();
  await start.locator(".quickcommand .caption").click();
  assert.deepEqual(await start.locator(".path").evaluateAll(paths =>
    paths.map(path => path.querySelectorAll(".link").length)
  ), [3, 3, 3]);
  await start.locator(".ai .caption").click();
  assert.equal(await start.locator(".link").count(), 3);
  const menu = page.locator(".home-results");
  const modifier = await page.evaluate(() => utools.isMacOS() ? "Meta" : "Control");
  await page.keyboard.press(modifier + "+k");
  const field = start.locator(".find input");
  assert.ok(await field.evaluate(el => el === document.activeElement));
  await field.fill("去空格");
  await menu.locator(".hit").filter({ hasText: "去空格" }).first().waitFor();
  await menu.getByLabel("固定到首页").first().click();
  await page.keyboard.press("Escape");
  await page.reload();
  await start.locator(".pin").getByText("去除空格").waitFor();
  await start.getByLabel("取消固定").click();
  await start.getByText("做一个美观的网络测速工具").click();
  const dialog = page.getByRole("dialog", { name: "AI 工作台" });
  await page
    .locator(".workbench-dialog:not(.workbench-enter-active)")
    .waitFor();
  assert.deepEqual(await dialog.boundingBox(), {
    x: 0,
    y: 0,
    width: 800,
    height: 550,
  });
  await checkWelcomeLayout(
    page,
    dialog.locator(".ai-assistant"),
    ".hero",
    ".welcome"
  );
  const draft = dialog.locator("textarea").first();
  assert.equal(await draft.inputValue(), "做一个美观的网络测速工具");
  // 工作台和首页应在同一块宿主亚克力上绘制主题，不能透出首页内容。
  const main = page.locator(".config-page-container > .main-content");
  const background = (el) => getComputedStyle(el).backgroundColor;
  const fallback = await dialog.evaluate(background);
  await page.evaluate(() => {
    const root = document.querySelector("#q-app").__vue_app__._instance.proxy;
    root.acrylic = true;
    root.previewTheme = {
      accent: "#385ac5", left: "#7488eb", right: "#4163a2", glassEffect: 6
    };
  });
  await page.waitForSelector("body.host-acrylic.panel-glass");
  assert.equal(await dialog.evaluate(background), "rgba(0, 0, 0, 0)");
  assert.equal(await main.evaluate(el => getComputedStyle(el).visibility), "hidden");
  const themeLayer = (el) => {
    const style = getComputedStyle(el.querySelector(".background-layer"));
    return [style.backgroundImage, style.maskImage, style.opacity];
  };
  assert.deepEqual(await dialog.evaluate(themeLayer), await main.evaluate(themeLayer));
  await page.evaluate(() => {
    const root = document.querySelector("#q-app").__vue_app__._instance.proxy;
    root.acrylic = false;
    root.previewTheme = null;
  });
  assert.equal(await dialog.evaluate(background), fallback);
  await draft.fill("保留这条草稿");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("tab", { name: "默认" }).click();
  await page.getByRole("button", { name: "AI 工作台", exact: true }).click();
  assert.equal(await draft.inputValue(), "保留这条草稿");
  await dialog.getByLabel("关闭 AI 工作台").click();
  await page.getByRole("button", { name: "开始", exact: true }).click();
  for (const [entry, selector] of [
    ["新建脚本", ".command-editor .monaco-editor"],
    ["新建流程", ".composer-canvas.editor .examples"],
    ["获取桌面路径", ".command-editor .monaco-editor"],
    ["模拟点击和填写表单", ".vue-flow__node-block"],
  ]) {
    await start.getByText(entry).click();
    const canvas = entry === "新建流程" || entry === "模拟点击和填写表单";
    if (canvas) {
      await page.waitForSelector(".compact-canvas");
      assert.equal(await page.locator(".composer-canvas .field").count(), 0);
      await page.getByLabel("命令名称").fill("小窗口测试");
      await page.setViewportSize({ width: 1280, height: 800 });
    }
    await page.waitForSelector(selector);
    assert.equal(await page.locator(".command-config .run .q-icon svg").count(), 1);
    if (entry === "新建流程") {
      const auto = page.locator(".field .dock [role=checkbox]");
      assert.equal(await auto.getAttribute("aria-checked"), "true");
      await auto.click();
      assert.equal(await auto.getAttribute("aria-checked"), "false");
      await auto.click();
      // 竖版还要给底部加号留出空间。
      const direction = page.locator(".field .dock button").filter({ hasText: /竖版|横版/ });
      for (const vertical of [false, true]) {
        await page.waitForFunction((vertical) => {
          const field = document.querySelector(".field");
          if (field.classList.contains("vertical") !== vertical) return false;
          const start = field.querySelector("article.start");
          if (!start) return false;
          const bottom = Math.max(
            start.getBoundingClientRect().bottom,
            start.querySelector(".insert").getBoundingClientRect().bottom
          );
          return field.querySelector(".welcome").getBoundingClientRect().top >= bottom + 16;
        }, vertical);
        const heights = await page.locator(".examples section > button").evaluateAll(
          (cards) => cards.map((card) => card.offsetHeight)
        );
        assert.equal(heights.length, 6);
        assert.equal(new Set(heights).size, 1);
        await direction.click();
      }
      await page.locator(".field .dock button").filter({hasText:"积木视图"}).click();
      await page.locator(".outline.editable").getByLabel("从这里添加").click();
      await page.locator(".palette.popup").getByLabel("关闭选择器").click();
      await page.getByLabel("返回画布").click();
      await page.evaluate(() => {
        window.workflowRecorder = {
          start(fn, end) {
            fn({ kind: "focus", app: "fixture", windowId: 42 });
            fn({ kind: "control", app: "fixture", selector: "confirm" });
            return () => end();
          },
        };
        window.quickcomposer.macos = {
          app: {
            launch: async (...args) => { window.replayed = [args]; },
          },
          tools: {
            pressButton: async (...args) => { window.replayed.push(args); },
          },
        };
      });
      const record = page.locator(".canvas-action[aria-pressed]");
      const color = () => record.evaluate((el) => getComputedStyle(el).color);
      const idle = await color();
      await record.click();
      await page.getByText(/请放慢操作节奏/).waitFor();
      await page.getByText("开始录制").click();
      assert.notEqual(await color(), idle);
      await page.getByText("停止录制", { exact: true }).click();
      assert.equal(await color(), idle);
      await page.getByText("回放", { exact: true }).click();
      await page.getByText("回放完成").waitFor();
      assert.deepEqual(await page.evaluate(() => window.replayed), [
        ["fixture"],
        ["fixture", "confirm", false, true],
      ]);
      assert.equal(await page.locator(".vue-flow__node-block").count(), 0);
      await page.keyboard.press("Escape");
      await page.locator(".q-dialog").waitFor({ state: "hidden" });
    }
    if (canvas) {
      await page.setViewportSize({ width: 800, height: 550 });
      await page.waitForSelector(".compact-canvas");
      assert.equal(
        await page.getByLabel("命令名称").inputValue(),
        "小窗口测试"
      );
    }
    await page.getByLabel("返回", { exact: true }).first().click();
    await page
      .locator(".config-page-container > .editor-container")
      .waitFor({ state: "hidden" });
  }
  await start.locator(".find input").fill("文本");
  await page.getByRole("option").first().locator("img").waitFor();
  await page.getByRole("option").first().click();
  await page.locator(".command-panels").waitFor();
  await start.waitFor({ state: "hidden" });
  const columns = () =>
    page
      .locator(".command-items")
      .first()
      .evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length
      );
  const createIcons = await page.locator(".footer-bar .create .q-icon svg").evaluateAll(
    (icons) => icons.map((svg) => svg.innerHTML)
  );
  assert.equal(createIcons.length, 2);
  assert.notEqual(createIcons[0], createIcons[1]);
  const chooseView = async (name) => {
    await page.locator(".footer-bar").getByText("视图").click();
    await page.locator(".q-menu").getByText(name).first().click();
    await page.locator(".q-menu").waitFor({ state: "hidden" });
  };
  assert.equal(await columns(), 2);
  const grid = page.locator(".command-items").first();
  assert.ok(
    await grid.evaluate((el) => {
      const { left, right } = el.getBoundingClientRect();
      const panel = el.closest(".command-panels").getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        left === panel.left &&
        right === panel.right &&
        style.paddingLeft === style.paddingRight
      );
    })
  );
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.waitForFunction(
    () => document.querySelector(".tag-bar").offsetWidth === 156
  );
  assert.equal(await columns(), 4);
  const home = page.locator(".start-entry");
  await home.click();
  await start.waitFor();
  assert.equal((await home.boundingBox()).width, 156);
  assert.equal((await start.boundingBox()).x, 156);
  await page.locator(".tag-bar .fixed-tag").first().click();
  await start.waitFor({ state: "hidden" });
  assert.equal((await home.boundingBox()).width, 156);
  await chooseView("高密度");
  assert.equal(await columns(), 5);
  await chooseView("面板");
  await page.waitForFunction(
    () => document.querySelector(".command-panels").offsetLeft === 52
  );
  assert.equal(await columns(), 9);
  await chooseView("标准");
  await page.setViewportSize({ width: 800, height: 550 });
  await page.evaluate(() => {
    const db = {
      put(doc) {
        localStorage.setItem("qc:doc:" + doc._id, JSON.stringify(doc));
      },
    };
    const manager =
      document.querySelector("#q-app").__vue_app__._instance.proxy
        .commandManager;
    for (const [order, code] of ["first", "second"].entries()) {
      const data = manager.getDefaultCommand("quickcomposer");
      Object.assign(data.features, { code, explain: code, cmds: [code] });
      data.order = order;
      if (order === 1) data.program = "quickcompose";
      db.put({ _id: "qc_" + code, data });
    }
    db.put({
      _id: "qca_index_management-assistant",
      data: {
        active: "draft",
        items: [
          { id: "draft", title: "未发送", draft: "未发送" },
          { id: "chat", title: "已发送", draft: "" },
        ],
      },
    });
    db.put({
      _id: "qca_chat",
      data: {
        messages: [
          { role: "user", content: "已发送" },
          { role: "assistant", content: "历史回复" },
        ],
      },
    });
  });
  await page.reload();
  const flow = start.locator(".quickcomposer");
  await flow.getByText("first", { exact: true }).waitFor();
  assert.equal(await flow.locator(".link .q-icon svg").first().innerHTML(), createIcons[1]);
  await flow.locator(".caption").click();
  await flow.getByText("second", { exact: true }).click();
  await page.waitForSelector(".composer-canvas.editor");
  await page.getByLabel("返回", { exact: true }).first().click();
  await page
    .locator(".config-page-container > .editor-container")
    .waitFor({ state: "hidden" });
  await flow.getByText("最近使用").waitFor();
  await page.reload();
  await flow.getByText("最近使用").waitFor();
  assert.equal(await flow.locator(".link").getAttribute("title"), "second");
  await start.getByText("已发送", { exact: true }).click();
  await dialog.getByText("历史回复", { exact: true }).waitFor();
  await dialog.getByLabel("关闭 AI 工作台").click();
  await start.getByLabel("设置", { exact: true }).click();
  const drawer = page.locator(".settings-drawer");
  await drawer.waitFor();
  assert.equal(await drawer.locator(".favorite").count(), 0);
  await drawer.locator("nav button").filter({ hasText: "外观" }).click();
  await drawer.getByText("日落", { exact: true }).click();
  const shade = drawer.locator(".shade .q-slider");
  const accent = () =>
    start.evaluate((el) => el.style.getPropertyValue("--theme"));
  const original = await accent();
  await shade.click({
    position: { x: (await shade.boundingBox()).width - 1, y: 12 },
  });
  assert.equal(await accent(), "");
  await shade.click({ position: { x: 95, y: 12 } });
  assert.notEqual(await accent(), original);
  await drawer.getByLabel("重置主题深浅").click();
  assert.equal(await accent(), original);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await drawer.waitFor({ state: "hidden" });
  assert.notEqual(await accent(), original);
  await start.getByLabel("设置", { exact: true }).click();
  await drawer.locator("nav button").filter({ hasText: "命令管理" }).click();
  await drawer.getByText("导出所有命令").waitFor();
  assert.equal(await drawer.getByText(/本页/).count(), 0);
  await start.locator("h1").click();
  await drawer.waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  await page.close();
  console.log("首次进入、全屏 AI 草稿、脚本与编排入口和搜索通过");
}

async function main() {
  await checkSession();
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(origin + "/__qc/session", (route) =>
      route.fulfill({ json: { binding: token, proxy: true } })
    );
    await page.route(origin + "/__qc/rpc", (route) =>
      route.continue({
        url: "http://127.0.0.1:" + server.address().port + "/rpc",
      })
    );
    await page.goto(origin + "/?debug");
    await page.waitForFunction(
      () => window.qcWeb || document.body.textContent.includes("初始化失败"),
      null,
      { timeout: 10000 }
    );
    assert.equal(
      await page.evaluate(() => window.qcWeb != null),
      true,
      await page.locator("body").innerText()
    );
    await page.waitForSelector(".web-bar", { timeout: 8000 });
    assert.equal(await page.evaluate(() => window.newPluginMethod(41)), 42);
    const native = await page.evaluate(async () => {
      let text = "";
      const reply = await window.askAIAgent(
        { prompt: "测试", context: [], tools: [] },
        { apiType: "openai", apiUrl: "https://example.invalid/v1", model: "test" },
        { onStream: chunk => { text += chunk; } }
      );
      const run = await window.qcBridge.runCommand({ program: "html", cmd: "" });
      return [reply.success, reply.result, text, run.output];
    });
    assert.deepEqual(native, [true, "宿主", "宿主", ["html"]]);
    console.log("WebProxy 模型流和 HTML 试跑转交宿主通过");
    const settings = await page.evaluate(() => {
      const app = document.querySelector("#q-app").__vue_app__._instance.proxy;
      const store = app.utools.dbStorage;
      const key = "future-setting";
      localStorage.setItem("qc:store:" + key, "false");
      const original = store.getItem(key);
      store.setItem(key, false);
      const override = store.getItem(key);
      store.removeItem(key);
      return [
        original,
        override,
        store.getItem(key),
        qcWeb.remote.utools.dbStorage.getItem(key),
        localStorage.getItem("qc:store:" + key),
      ];
    });
    assert.deepEqual(settings, [
      { enabled: true },
      false,
      null,
      { enabled: true },
      "false",
    ]);
    const filtered = await page.evaluate(async () => {
      return [
        utools.hideMainWindowTypeString("A"),
        utools.hideMainWindowPasteFile(["test.txt"]),
        utools.hideMainWindowPasteImage(new Uint8Array([12]))[0],
        utools.hideMainWindowPasteText("B"),
        typeof utools.onScheduleTrigger,
      ];
    });
    assert.deepEqual(filtered, ["A", ["test.txt"], 12, "B", "undefined"]);
    const result = await page.evaluate(async () => {
      const obj = quickcommand.counter().add(4).add(7);
      const seen = new Promise((resolve) => obj.notify(resolve));
      const record = { a: 1n, d: new Date(1234) };
      record.self = record;
      const data = obj.echo(record);
      return [
        obj === utools.demo,
        obj.same(obj),
        obj.n,
        await obj.read(),
        await obj.fail().catch((e) => e.message),
        obj.bytes().toString(),
        data.self === data,
        data.d.getTime(),
        String(data.a),
        quickcomposer.math.basic.sqrt(81),
        quickcomposer.data.string.trim(" 测试 "),
        await Promise.race([
          seen,
          new Promise((resolve) => setTimeout(() => resolve(null), 2000)),
        ]),
      ];
    });
    assert.deepEqual(result, [
      true,
      true,
      11,
      11,
      "异步错误",
      "测试",
      true,
      1234,
      "1",
      9,
      "测试",
      11,
    ]);
    assert.equal(counter.n, 11);
    await require("./webEnvironment.cjs")(browser, origin);
    await require("./webCommon.cjs")(browser, origin);
    await require("./webAITools.cjs")(browser, origin);
    await checkExamples(browser);
    await checkMissingText(browser);
    await checkNotes(browser);
    await checkCanvas(browser);
    await require("./webRecorder.cjs")(browser);
    await require("./webCanvasAgent.cjs")(browser, origin);
    await checkStartPage(browser);
    assert.deepEqual(errors, []);
    console.log(
      "跨进程同步调用、方法链、对象身份、循环引用、二进制、异步异常、回调通过"
    );
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
