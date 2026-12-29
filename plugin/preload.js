// Production ships main.js directly as preload.js. Only this development
// wrapper observes the globals installed by the synchronous preload.
let startBridge;
if (window.utools.isDev?.()) {
  const entry = "./lib/webBridge";
  const fs = require("fs");
  const path = require("path");
  if (fs.existsSync(path.join(__dirname, entry, "index.js"))) {
    try {
      startBridge = require(entry).capture(window);
    } catch (error) {
      console.warn("Web 调试模块加载失败", error);
    }
  }
}

require("./main");

try {
  startBridge?.();
} catch (error) {
  console.warn("Web 调试服务启动失败", error);
}
