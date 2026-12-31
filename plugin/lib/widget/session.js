const { createRunContext } = require("../run/runContext");

// 每份 HTML 独占一次运行。主题、尺寸、置顶变化不重建会话。
function createWidgetSession(api, { code, title }, onError) {
  const ctx = createRunContext(
    { code, name: title, trigger: "widget", program: "html" },
    {
      onLog: (_, entry) => {
        if (entry.level === "error") onError?.(entry.text);
      },
    }
  );
  const quickcommand = {
    ...api,
    runCode(script, options) {
      if (ctx.isAborted) return Promise.reject(ctx.signal.reason);
      return ctx.trackPromise(api.runCode(script, { ...options, runContext: ctx }));
    },
    spawn(script, options) {
      if (ctx.isAborted) throw ctx.signal.reason;
      return api.spawn(script, { ...options, runContext: ctx });
    },
  };
  let drained;
  return {
    quickcommand,
    dispose() {
      if (!drained) {
        ctx.abort("组件页面已卸载");
        drained = ctx.drainTasks();
      }
      return drained;
    },
  };
}

module.exports = { createWidgetSession };
