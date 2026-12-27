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
