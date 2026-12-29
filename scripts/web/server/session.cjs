const { randomBytes } = require("node:crypto");
const { promisify } = require("node:util");
const execFile = promisify(require("node:child_process").execFile);
const { readFile } = require("node:fs/promises");
const http = require("node:http");

// Check the client end of this exact loopback connection, not the server end.
// Fetch metadata protects against foreign sites but is forgeable by local apps.
async function sameUser({ remotePort, localPort }) {
  if (process.platform === "darwin") {
    const { stdout } = await execFile(
      "/usr/sbin/lsof",
      [
        "-nP",
        "-a",
        "-u",
        String(process.getuid()),
        "-iTCP@127.0.0.1:" + remotePort,
        "-sTCP:ESTABLISHED",
        "-Fn",
      ],
      { timeout: 4000 }
    );
    return stdout
      .split("\n")
      .includes("n127.0.0.1:" + remotePort + "->127.0.0.1:" + localPort);
  }
  if (process.platform === "linux") {
    const address = (port) =>
      "0100007F:" + port.toString(16).toUpperCase().padStart(4, "0");
    const tcp = await readFile("/proc/net/tcp", "utf8");
    return tcp.split("\n").some((line) => {
      const fields = line.trim().split(/\s+/);
      return (
        fields[1] === address(remotePort) &&
        fields[2] === address(localPort) &&
        fields[3] === "01" &&
        Number(fields[7]) === process.getuid()
      );
    });
  }
  if (process.platform === "win32") {
    const script = `$c=Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort ${remotePort} -RemoteAddress 127.0.0.1 -RemotePort ${localPort} -State Established -ErrorAction Stop
$p=Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)"
(Invoke-CimMethod -InputObject $p -MethodName GetOwnerSid).Sid -eq [Security.Principal.WindowsIdentity]::GetCurrent().User.Value`;
    const { stdout } = await execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, timeout: 8000 }
    );
    return stdout.trim() === "True";
  }
  return false;
}

function browserSession(origin, token, verifyPeer = sameUser) {
  const binding = randomBytes(32).toString("hex");
  const { host } = new URL(origin);
  return async (req, res, next) => {
    if (!["/__qc/session", "/__qc/rpc"].includes(req.url)) return next();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    function fail(status, error) {
      if (!res.headersSent)
        res.writeHead(status).end(JSON.stringify({ error }));
      else res.destroy();
    }
    if (
      req.method !== "POST" ||
      req.socket.remoteAddress !== "127.0.0.1" ||
      req.headers.host !== host ||
      req.headers.origin !== origin ||
      req.headers["sec-fetch-site"] !== "same-origin"
    )
      return fail(403, "仅允许本机同源请求");
    if (req.url === "/__qc/session") {
      if (req.headers["x-qc-session"] !== "1")
        return fail(403, "无效的会话请求");
      let verified = false;
      try {
        verified = await verifyPeer(req.socket);
      } catch {
        /* fail closed */
      }
      if (!verified)
        return fail(403, "无法确认浏览器和开发服务属于同一系统用户");
      return res.end(JSON.stringify({ proxy: token.length === 96, binding }));
    }
    if (req.headers.authorization !== "Bearer " + binding)
      return fail(403, "开发会话已更换，请刷新页面");
    // Forward only the fixed plugin endpoint. Never return its credential to JS.
    const upstream = http.request(
      {
        hostname: "127.0.0.1",
        port: 18913,
        path: "/rpc",
        method: "POST",
        headers: {
          origin,
          authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
      },
      (reply) => {
        res.writeHead(reply.statusCode);
        reply.on("error", () => res.destroy());
        reply.pipe(res);
      }
    );
    upstream.on("error", () => fail(503, "开发版插件未就绪"));
    res.on("close", () => upstream.destroy());
    req.pipe(upstream);
  };
}
module.exports = browserSession;
