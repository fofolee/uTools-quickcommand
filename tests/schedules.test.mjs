import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/js/schedules.js", import.meta.url));
const { supportsSchedules, listenSchedules, requestTask, removeTask } =
  await import("data:text/javascript;base64," + source.toString("base64"));
let tasks = [{ code: "unrelated" }];
let trigger;
const api = {
  getSchedules: () => tasks,
  requestSchedule: async () => {},
  removeSchedule(code) {
    tasks = tasks.filter((task) => task.code !== code);
  },
  onScheduleTrigger(callback) {
    trigger = callback;
  },
};
assert(!supportsSchedules({}));
assert(supportsSchedules(api));
await assert.rejects(requestTask(api, "demo", "测试", 100), /未创建/);
api.requestSchedule = async (task) => tasks.push(task);
const cron = { cron: "0 9 * * *" };
const result = await requestTask(api, "demo", "测试", cron);
assert.deepEqual(result.demo.trigger, cron);
assert.deepEqual(Object.keys(result), ["demo"]);
const calls = [];
listenSchedules(api, async (code) => calls.push(code));
await trigger(tasks[0]);
await trigger(result.demo);
assert.deepEqual(calls, ["demo"]);
listenSchedules(api, async () => {
  throw new Error("执行失败");
});
await assert.rejects(trigger(result.demo), /执行失败/);
assert.deepEqual(removeTask(api, "demo"), {});
assert.equal(tasks.length, 1);
const once = await requestTask(api, "demo", "测试", 12345);
assert.equal(once.demo.trigger, 12345);
console.log("定时任务测试通过");
