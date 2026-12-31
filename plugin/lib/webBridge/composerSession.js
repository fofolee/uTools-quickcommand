// AbortSignal 不能经对象代理序列化，在宿主为每次画布运行保留独立上下文。
module.exports = function composerSession(win, requests) {
  const activity = require("../run/asyncActivity");
  const { createRunContext } = require("../run/runContext");
  activity.install(require);
  const ctx = createRunContext({ program: "quickcomposer" });
  requests.add(ctx);
  ctx.trackDisposer(() => requests.delete(ctx));
  const bind = (source) =>
    Object.fromEntries(
      Object.entries(source).map(([key, value]) => [
        key,
        typeof value === "function"
          ? (...args) => {
              ctx.signal.throwIfAborted();
              return activity.run(ctx, () => value.apply(source, args));
            }
          : value && typeof value === "object"
          ? bind(value)
          : value,
      ])
    );
  return {
    browser: bind(win.quickcomposer.browser),
    askAI(content, config, options) {
      ctx.signal.throwIfAborted();
      return win.quickcommand.askAI(content, config, {
        ...options,
        signal: ctx.signal,
      });
    },
    close(stopped) {
      if (stopped) ctx.abort();
      else ctx.finish();
    },
  };
};
