const assert = require("node:assert/strict");
module.exports = async (browser, origin) => {
  const p = await browser.newPage({ viewport: { width: 1360, height: 850 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(4000);
  try {
    const insert = async (label) => {
      await p.goto(origin + "/?offline&canvas");
      await p.getByLabel("搜索节点").fill(label);
      await p.locator(".palette .op").first().click();
      await p.evaluate(() => {
        window.calls = [];
        window.quickcommand = { ...window.quickcommand };
        window.quickcomposer = { ...window.quickcomposer };
        window.utools = { ...window.utools };
        window.actions = [];
        for (const name of ["Move", "Click", "DoubleClick", "RightClick"]) {
          window.utools["simulateMouse" + name] = (x, y) =>
            window.actions.push([name, x, y]);
        }
        const canvas = document.createElement("canvas");
        canvas.width = 2000;
        canvas.height = 1600;
        window.quickcomposer.simulate = {
          captureScreen: async () => canvas.toDataURL(),
        };
        window.utools.getPrimaryDisplay = () => ({
          bounds: { x: 0, y: 0, width: 1000, height: 800 },
        });
        window.quickcommand.askAI = async (content, config, options) => {
          const img = new Image();
          if (content.images) {
            img.src = content.images[0];
            await img.decode();
          }
          window.calls.push({
            prompt: content.prompt,
            width: img.naturalWidth,
            height: img.naturalHeight,
            system: content.system,
          });
          return {
            success: true,
            result: JSON.stringify(
              content.images
                ? { found: true, box: [100, 200, 300, 400] }
                : { id: 1 }
            ),
          };
        };
      });
    };
    const run = p.locator(".top .primary");
    await insert("AI 分类");
    await p.getByLabel("待分类内容", { exact: true }).fill("软件打不开");
    await p.getByLabel("分类名称 1").fill("故障");
    await p.getByText("＋ 添加分类", { exact: true }).click();
    await p.getByLabel("分类名称 3").fill("咨询");
    await run.click();
    await p.waitForFunction(() => window.calls.length === 1);
    const call = await p.evaluate(() => window.calls[0]);
    assert.equal(call.prompt, "软件打不开");
    assert.match(call.system, /故障/);
    assert.match(call.system, /咨询/);
    await insert("AI 屏幕元素定位");
    await p.getByLabel("目标元素", { exact: true }).fill("搜索按钮");
    await p.getByText("指定区域", { exact: true }).click();
    const action = (label) =>
      p.locator(".target-action").getByText(label, { exact: true });
    await p.getByLabel("起点 X").fill("30");
    await action("移动").click();
    await run.click();
    await p.waitForFunction(() => window.calls.length === 1);
    const frame = await p.evaluate(() => window.calls[0]);
    assert.equal(frame.prompt, "搜索按钮");
    assert.equal(frame.width, 1200);
    assert.equal(frame.height, 800);
    await p.waitForFunction(() => window.actions.length === 1);
    await p.getByText("传入图片", { exact: true }).click();
    assert.equal(await p.locator(".target-action button:disabled").count(), 4);
    const results = await p.evaluate(async () => {
      const run = (range, source, action = "none") =>
        window.evalCodeInSandbox(
          "quickcommand.locateAI('目标'," +
            JSON.stringify(range) +
            ",source,undefined,action)",
          { source, action }
        );
      const region = await run(
        "region",
        {
          x: 200,
          y: 100,
          width: 400,
          height: 300,
        },
        "click"
      );
      const image = await run(
        "image",
        await window.quickcomposer.simulate.captureScreen(),
        "click"
      );
      const screen = await run("screen");
      window.utools.isMacOS = () => true;
      window.quickcomposer.macos = {
        app: {
          getFrontmost: async () => ({
            window: { position: [10, 20], size: [200, 100] },
          }),
        },
      };
      const mac = await run("window", null, "dblclick");
      window.utools.isMacOS = () => false;
      window.utools.isWindows = () => true;
      window.quickcomposer.windows = {
        window: {
          getWindowInfo: async () => [
            { x: 20, y: 40, width: 400, height: 200 },
          ],
        },
      };
      const win = await run("window", null, "rightclick");
      let handle = 0;
      window.quickcomposer.windows.window.getWindowInfo = async () => [
        { handle: ++handle, x: 20, y: 40, width: 400, height: 200 },
      ];
      const stale = await run("window", null, "click").catch(
        (e) => e.message || String(e)
      );
      window.quickcommand.askAI = async () => ({
        success: true,
        result: '{"found":false}',
      });
      const missing = await run("screen", null, "click");
      return { region, image, screen, mac, win, missing, stale };
    });
    for (const [key, x, y] of [
      ["region", 280, 190],
      ["image", 400, 480],
      ["screen", 200, 240],
      ["mac", 50, 50],
      ["win", 100, 100],
    ]) {
      assert.equal(results[key].x, x, key);
      assert.equal(results[key].y, y, key);
    }
    assert.match(results.stale, /窗口已变化/);
    assert.deepEqual(results.missing, {
      found: false,
      x: null,
      y: null,
      rect: null,
    });
    assert.deepEqual(results.region.rect, {
      x: 240,
      y: 160,
      width: 80,
      height: 60,
    });
    assert.deepEqual(await p.evaluate(() => window.actions), [
      ["Move", 150, 120],
      ["Click", 280, 190],
      ["DoubleClick", 50, 50],
      ["RightClick", 100, 100],
    ]);
    await insert("屏幕找图");
    await p.evaluate(() => {
      window.quickcomposer.simulate.findImage = async (url, options) => {
        window.actions.push([
          url.startsWith("data:image/png"),
          options,
          !!document.querySelector(".image-preview img"),
        ]);
        return {
          x: 873,
          y: 1111,
          centerX: 907,
          centerY: 1151,
          width: 69,
          height: 80,
          confidence: 0.961,
        };
      };
    });
    await p.getByRole("button", { name: "框选截图" }).click();
    await p.locator(".image-preview img").waitFor();
    await p.getByText("指定区域", { exact: true }).click();
    await p.getByLabel("起点 X").fill("10");
    await p.getByLabel("模板缩放百分比").fill("125");
    await p.locator(".image-search-editor .q-slider").click();
    await action("右击").click();
    await p.getByText("试找（不操作鼠标）").click();
    await p
      .locator(".image-search-editor [role=status]")
      .filter({
        hasText: "已找到 · 中心坐标 (907, 1151) · 尺寸 69 × 80 · 匹配度 96.1%",
      })
      .waitFor();
    await run.click();
    await p.waitForFunction(() => window.actions.length === 2);
    const params = {
      threshold: 0.8,
      scale: 1.25,
      region: { x: 10, y: 0, width: 600, height: 400 },
    };
    const calls = await p.evaluate(() => window.actions);
    assert.deepEqual(calls[0], [
      true,
      { ...params, mouseAction: "none" },
      false,
    ]);
    assert.deepEqual(calls[1].slice(0, 2), [
      true,
      { ...params, mouseAction: "rightclick" },
    ]);
    assert.deepEqual(errors, []);
    console.log(
      "AI 分类编辑、视觉定位区域裁剪、传入图片、主屏与双平台窗口坐标换算、找图和鼠标行为通过"
    );
  } catch (e) {
    console.error(errors, (await p.locator("body").innerText()).slice(-530));
    throw e;
  } finally {
    await p.close();
  }
};
