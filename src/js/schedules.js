// 仅管理快捷命令自己的任务，保留用户脚本创建的其他任务。
const prefix = "qc_cron_";

export function supportsSchedules(api) {
  return [
    "requestSchedule",
    "getSchedules",
    "removeSchedule",
    "onScheduleTrigger",
  ].every((name) => typeof api[name] === "function");
}

export function listSchedules(api) {
  return Object.fromEntries(
    api
      .getSchedules()
      .filter((task) => task.code.startsWith(prefix))
      .map((task) => [task.code.slice(prefix.length), task])
  );
}

export function listenSchedules(api, run) {
  api.onScheduleTrigger(async ({ code }) => {
    if (!code.startsWith(prefix)) return;
    await run(code.slice(prefix.length));
  });
}

export async function requestTask(api, code, label, trigger) {
  await api.requestSchedule({ code: prefix + code, label, trigger });
  // 用户取消授权时 Promise 也可能正常完成。
  const tasks = listSchedules(api);
  if (!tasks[code]) throw new Error("未创建任务，请在 uTools 中确认授权");
  return tasks;
}

export function removeTask(api, code) {
  api.removeSchedule(prefix + code);
  const tasks = listSchedules(api);
  if (tasks[code]) throw new Error("任务仍在运行，请检查 uTools 定时任务");
  return tasks;
}
