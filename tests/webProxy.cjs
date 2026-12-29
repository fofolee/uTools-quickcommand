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
const registry = new Map(
  require("../plugin/lib/webObjects")({
    utools: {
      getAppVersion: () => "8.1.1",
      getWindowType: () => "detach",
      get demo() {
        return counter;
      },
    },
    quickcommand: { counter: () => counter },
    quickcomposer: {
      data: require("../plugin/lib/quickcomposer/data"),
      math: require("../plugin/lib/quickcomposer/math"),
    },
  })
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
async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http://127.0.0.1:18913/rpc", (route) =>
      route.continue({
        url: "http://127.0.0.1:" + server.address().port + "/rpc",
      })
    );
    await page.goto(origin + "/?proxy#" + token);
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
