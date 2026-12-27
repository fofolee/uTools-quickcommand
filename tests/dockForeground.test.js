const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { spawnSync } = require("node:child_process");

if (process.platform === "darwin") {
  // 用非空发送者在监听进程内发通知，避免测试抢占用户焦点。
  const script = readFileSync(require.resolve("../plugin/lib/dock/foreground.jxa"), "utf8")
    .replace("$.NSRunLoop.currentRunLoop.run;", `
      workspace.notificationCenter.postNotificationNameObject(
        $.NSWorkspaceDidActivateApplicationNotification, workspace);
    `);
  const result = spawnSync("/usr/bin/osascript", ["-l", "JavaScript", "-e", script], {
    encoding: "utf8", timeout: 5000,
  });
  assert.equal(result.status, 0, result.stderr);
  const events = result.stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.ok(events.length >= 2, "应收到初始状态及非空发送者的应用切换通知");
  assert.ok(events.every(event => event.app));
  console.log("macOS 前台应用初始状态及通知发送者匹配通过");
}

// 校验 Windows 前台监听源码包含最小化、恢复、标题变化、不可见过滤、去重与路径兜底
const winCs = readFileSync(require.resolve("../plugin/lib/csharp/window.cs"), "utf8");
for (const pattern of [
  /EVENT_SYSTEM_MINIMIZESTART/,
  /EVENT_SYSTEM_MINIMIZEEND/,
  /EVENT_OBJECT_NAMECHANGE/,
  /IsIconic\(hwnd\)/,
  /!IsWindowVisible\(hwnd\)/,
  /QueryFullProcessImageName/,
  /payload == lastOutput/,
  /WINEVENT_SKIPOWNPROCESS/,
]) {
  assert.match(winCs, pattern, `window.cs 缺少 ${pattern}`);
}

// 校验 C# 缓存检测逻辑
const csharpIndex = readFileSync(require.resolve("../plugin/lib/csharp/index.js"), "utf8");
assert.match(csharpIndex, /isCsharpSourceChanged/);
console.log("Windows 前台监听策略与 C# 缓存重编检查通过");
