// Full RPC is opt-in and uses a separate development session.
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const session = path.join(os.homedir(), ".quickcommand-web-session");
const origin = "http://127.0.0.1:18912";

function methods({ utools, quickcommand, quickcomposer }, scratch) {
  return new Map([
    ...require("./capabilities")({ utools }),
    [
      "host",
      () => ({
        windowType: utools.getWindowType?.(),
        version: utools.getAppVersion(),
        desktop: utools.getPath("desktop"),
        platform: process.platform,
        dark: utools.isDarkColors(),
      }),
    ],
    ["scratch.get", () => utools.dbStorage.getItem(scratch)],
    [
      "scratch.put",
      (command) => {
        if (
          command?.program !== "quickcomposer" ||
          !Array.isArray(command.flows)
        )
          throw Error("仅支持编排测试副本");
        utools.dbStorage.setItem(scratch, command);
        return true;
      },
    ],
    [
      "scratch.remove",
      () => {
        utools.dbStorage.removeItem(scratch);
        return utools.dbStorage.getItem(scratch) == null;
      },
    ],
    ["utools.getAppVersion", () => utools.getAppVersion()],
    ["utools.isDarkColors", () => utools.isDarkColors()],
    [
      "quickcommand.markdownParse",
      (text) => quickcommand.markdownParse(String(text)),
    ],
    [
      "quickcommand.asyncSleep",
      (ms) => {
        if (!Number.isInteger(ms) || ms < 0 || ms > 5000)
          throw Error("等待范围为 0–5000 毫秒");
        return quickcommand.asyncSleep(ms);
      },
    ],
    [
      "quickcomposer.data.string.trim",
      (text) => quickcomposer.data.string.trim(String(text)),
    ],
    [
      "utools.ubrowser",
      async (steps) => {
        if (
          !Array.isArray(steps) ||
          steps.length > 60 ||
          steps[0]?.[0] !== "goto" ||
          steps[0][1] !== origin + "/fixture.html"
        )
          throw Error("仅允许本地测试页");
        let browser = utools.ubrowser.goto(origin + "/fixture.html");
        for (const [key, selector, value] of steps.slice(1)) {
          if (
            !["wait", "value", "check", "click"].includes(key) ||
            !/^#[a-z]+$/i.test(selector) ||
            typeof selector !== "string"
          )
            throw Error("不支持的网页操作");
          if (key === "check") browser = browser.check(selector, !!value);
          else if (key === "value")
            browser = browser.value(selector, String(value));
          else browser = browser[key](selector);
        }
        return browser
          .evaluate(() => document.querySelector("#result").textContent)
          .run({ show: false });
      },
    ],
  ]);
}
function sessionToken() {
  try {
    if (Date.now() - fs.statSync(session).mtimeMs > 30000) return;
    const token = fs.readFileSync(session, "utf8");
    if (/^[a-f0-9]{64}(?:[a-f0-9]{32})?$/.test(token)) return token;
  } catch (e) {
    if (e.code !== "ENOENT") console.warn(e);
  }
}
function createBridge(api, token, forPage) {
  const scratch =
    "qcWebTest_" +
    require("crypto")
      .createHash("sha256")
      .update(token)
      .digest("hex")
      .slice(0, 20);
  const allowed = methods(api, scratch);
  let objects;
  if (token.length === 96) {
    allowed.set("api.inventory", () => require("./inventory")(api));
    objects = require("./objects")(api, forPage);
    for (const [name, fn] of objects) allowed.set(name, fn);
  }
  const server = http.createServer(async (req, res) => {
    const reply = (status, data) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    if (
      req.headers.host !== "127.0.0.1:18913" ||
      req.headers.origin !== origin ||
      req.url !== "/rpc"
    )
      return reply(403, { error: "禁止访问" });
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader(
      "Access-Control-Allow-Headers",
      "authorization, content-type"
    );
    res.setHeader("Access-Control-Allow-Methods", "POST");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    if (
      req.method !== "POST" ||
      !token ||
      req.headers.authorization !== "Bearer " + token
    )
      return reply(403, { error: "会话无效" });
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 1024 * 1024) return reply(413, { error: "请求过大" });
      }
      // Chromium can throttle timers in a detached background renderer.
      if (sessionToken() !== token) return reply(403, { error: "会话已结束" });
      const { method, args = [] } = JSON.parse(body);
      if (!allowed.has(method) || !Array.isArray(args))
        return reply(400, { error: "未开放此方法" });
      reply(200, { result: await allowed.get(method)(...args) });
    } catch (e) {
      reply(400, { error: e.message });
    }
  });
  server.once("close", () => objects?.dispose());
  return server;
}
// Capture only globals added by the synchronous plugin preload, before any
// application or page script runs. Never hand a Window object to the codec.
function capture(api) {
  const before = new Set(Object.getOwnPropertyNames(api));
  return () => {
    const added = Object.getOwnPropertyNames(api).filter(
      (key) => !before.has(key)
    );
    start(api, added);
  };
}
function start(api, added) {
  // App.vue replaces window.utools after preload. Retain the same private
  // roots for later sessions, including explicitly enabled object proxies.
  const { utools, quickcommand, quickcomposer } = api;
  const forPage = require("./preload")(api, added);
  let server, active;
  function close() {
    server?.close();
    server?.closeAllConnections?.();
    server = active = undefined;
  }
  function refresh() {
    try {
      const token = sessionToken();
      if (token === active) return;
      close();
      if (!token) return;
      const next = createBridge(
        { utools, quickcommand, quickcomposer },
        token,
        forPage
      );
      next.on("error", (err) => {
        if (server === next) close();
        if (err.code !== "EADDRINUSE") console.warn(err);
      });
      server = next;
      active = token;
      server.listen(18913, "127.0.0.1");
    } catch (e) {
      close();
      if (e.code !== "ENOENT") console.warn(e);
    }
  }
  refresh();
  const timers = require("timers");
  const timer = timers.setInterval(refresh, 2000);
  fs.watchFile(session, { interval: 1000, persistent: false }, refresh);
  api.addEventListener(
    "pagehide",
    () => {
      fs.unwatchFile(session, refresh);
      timers.clearInterval(timer);
      close();
    },
    { once: true }
  );
}
module.exports = { session, origin, capture };
