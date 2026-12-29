const fs = require("fs");
const { execFileSync } = require("child_process");
const { session, origin } = require("../../plugin/lib/webBridge");
try {
  const token = fs.readFileSync(session, "utf8");
  if (
    !/^[a-f0-9]{64}(?:[a-f0-9]{32})?$/.test(token) ||
    Date.now() - fs.statSync(session).mtimeMs > 30000
  )
    throw Error();
  const url = origin + (token.length === 96 ? "/?proxy#" : "/#") + token;
  if (process.platform === "win32")
    execFileSync("rundll32", ["url.dll,FileProtocolHandler", url]);
  else execFileSync(process.platform === "darwin" ? "open" : "xdg-open", [url]);
} catch {
  console.error("无法打开会话，请检查 npm run dev:web 和系统默认浏览器");
  process.exitCode = 1;
}
