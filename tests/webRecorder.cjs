const assert = require("node:assert/strict");

// 用真实 Chromium 文档执行录制函数，只模拟 uBrowser 的链式调用和窗口返回值。
module.exports = async function checkRecorder(browser) {
  const { startBrowser } = await import(
    "../src/js/composer/recording/browser.js"
  );
  const page = await browser.newPage();
  await page.route("**/*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<body style="height:2400px">
        <button id="save">保存</button><a id="next" href="/next">下一页</a>
        <div id="box" style="height:120px;overflow:auto"><p style="height:800px">long</p></div>
        <input id="password" type="password"></body>`,
    })
  );
  const instance = { id: 42, url: "about:blank" };
  let target, evaluations;
  const api = {
    getIdleUBrowsers: () => [],
    ubrowser: {
      goto() {
        return { run: async () => [instance] };
      },
      evaluate(fn, ...args) {
        return {
          async run(id) {
            assert.equal(id, instance.id);
            const result = await page.evaluate(
              "(" + fn.toString() + ")(..." + JSON.stringify(args) + ")"
            );
            if (++evaluations === 1) await page.goto(target);
            return [result, instance];
          },
        };
      },
    },
  };
  const events = [];
  async function record(url, destination, action) {
    await page.goto("about:blank");
    target = destination;
    evaluations = 0;
    let stop;
    const done = new Promise((resolve) => {
      stop = startBrowser(api, url, (e) => events.push(e), resolve);
    });
    try {
      if (action) {
        await page.waitForSelector("div[style*='2147483647']", {
          timeout: 4000,
        });
        await action(stop);
      }
      return await done;
    } finally {
      stop();
    }
  }
  try {
    const www = "https://www.example.test/";
    const reason = await record("http://example.test", www, async (stop) => {
      await page.click("#save");
      stop();
    });
    assert.equal(reason, "");
    assert.deepEqual(
      events.map((e) => e.selector),
      ["#save"]
    );
    assert.equal(await page.locator("div[style*='2147483647']").count(), 0);
    events.length = 0;
    assert.equal(
      await record(www, www, async (stop) => {
        await page.fill("#password", "dummy");
        await page.evaluate(() => {
          document.querySelector("#box").scrollTop = 165;
          window.scrollTo(0, 440);
        });
        await page.waitForTimeout(200);
        await page.click("#next");
        await page.waitForURL("**/next");
        stop();
      }),
      ""
    );
    assert(
      events.some(
        (e) => e.kind === "scroll" && e.selector === "#box" && e.y === 165
      )
    );
    assert(
      events.some((e) => e.kind === "scroll" && !e.selector && e.y === 440)
    );
    assert(events.some((e) => e.kind === "click" && e.selector === "#next"));
    const fields = events.filter((e) => e.selector === "#password");
    assert(
      fields.length &&
        fields.every((e) => e.kind === "manual" && !("value" in e))
    );
    assert(!JSON.stringify(events).includes("dummy"));
    const { appendAction, buildSteps } = await import(
      "../src/js/composer/recording/steps.js"
    );
    const { generateUBrowserCode } = await import(
      "../src/js/composer/generateUBrowserCode.js"
    );
    const review = [];
    for (const event of [...fields, ...fields]) appendAction(review, event);
    assert.equal(review.length, 1);
    const flow = { commands: [], customVariables: [] };
    for (const url of ["", www]) {
      const plan = buildSteps(
        review,
        url,
        flow,
        () => ({}),
        generateUBrowserCode
      );
      assert.equal(plan.commands.length, 1);
      const [step] = plan.commands;
      assert.match(step.label, /密码/);
      const [slot] = plan.variables;
      assert.equal(slot.type, "password");
      assert.equal(slot.value, undefined);
      assert(!JSON.stringify(plan).includes("dummy"));
      const arg = url ? step.argvs.operations[1].args[1] : step.argvs[0];
      assert.equal(arg.binding.source, slot.id);
      review[0].skip = true;
      assert.equal(
        buildSteps(review, url, flow, () => ({}), generateUBrowserCode).commands
          .length,
        0
      );
      review[0].skip = false;
    }
    events.length = 0;
    assert.equal(
      await record(www, www, async (stop) => {
        await page.goto("https://example.test");
        await page.waitForSelector("div[style*='2147483647']", {
          timeout: 3000,
        });
        await page.click("#save");
        stop();
      }),
      ""
    );
    assert.equal(events[0].selector, "#save");
    for (const url of [
      "https://elsewhere.test",
      "http://www.example.test",
      "https://www.example.test:8443",
    ]) {
      assert.match(await record(www, url), /确认最终网址/);
      assert.equal(await page.locator("div[style*='2147483647']").count(), 0);
    }
    // 不轮询，直接跨文档，验证点击被交接且只能消费一次。
    const { capturePage } = await import(
      "../src/js/composer/recording/browser.js"
    );
    const sample = () =>
      page.evaluate(
        "(" + capturePage.toString() + ")('__test',location.origin,false)"
      );
    await page.goto(www);
    await sample();
    await page.click("#next");
    await page.waitForURL("**/next");
    assert.equal((await sample()).events[0].selector, "#next");
    assert.deepEqual((await sample()).events, []);
    // 旧宿主只在闲置窗口列表里延迟提供新窗口地址。
    let polls = 0;
    api.ubrowser.goto = () => ({ run: async () => [] });
    api.getIdleUBrowsers = () => {
      polls++;
      if (polls === 1) return [];
      return [{ id: instance.id, url: polls === 2 ? "about:blank" : www }];
    };
    assert.equal(await record(www, www, (stop) => stop()), "");
    assert.ok(polls >= 3);
    console.log(
      "uBrowser 空白页、入口重定向、点击、受保护输入占位、停止和跨域续录通过"
    );
  } finally {
    await page.close();
  }
};
