// Exercise the real JXA loop with a deterministic workspace. Never sample the test host.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(
  require.resolve("../plugin/lib/recorder/mac.jxa"),
  "utf8"
);
const frames = [
  "org.yuanli.utools",
  "com.apple.Safari",
  "com.apple.Safari",
  "com.apple.finder",
];
let index = 0;
const actions = [];
const $ = {
  getppid: () => (index < frames.length ? 123 : 1),
  NSWorkspace: {
    sharedWorkspace: {
      get frontmostApplication() {
        return { bundleIdentifier: frames[index] };
      },
    },
  },
  NSRunLoop: {
    currentRunLoop: {
      runUntilDate() {
        index++;
      },
    },
  },
  NSDate: { dateWithTimeIntervalSinceNow: (s) => s },
  CGEventSourceButtonState: (_, button) => button === 0 && index === 0,
  // The second click starts and ends between polls.
  CGEventSourceCounterForEventType: (_, type) =>
    type === 1 && index >= 2 ? 1 : 0,
  CGEventSourceKeyState: (_, key) => index === 3 && key === 48,
  NSEvent: { mouseLocation: { x: 25, y: 40 } },
  NSScreen: { screens: { firstObject: { frame: { size: { height: 800 } } } } },
  AXIsProcessTrusted: () => false,
};
vm.runInNewContext(
  source + "\nsend = action => record(JSON.stringify(action)); run([])",
  {
    ObjC: { import() {}, bindFunction() {}, unwrap: (x) => x },
    $,
    record: (s) => actions.push(JSON.parse(s)),
  },
  { timeout: 1000 }
);
assert.deepEqual(actions, [
  { kind: "focus", app: "com.apple.Safari", windowId: 0 },
  { kind: "mouse", button: "Click", x: 25, y: 760 },
  { kind: "focus", app: "com.apple.finder", windowId: 0 },
  { kind: "key", key: "tab", mods: [] },
]);
console.log("Mac 录制循环与宿主退出清理测试通过");
