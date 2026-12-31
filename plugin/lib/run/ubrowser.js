// 隐藏的 uBrowser 在 run 结束时会被销毁。分步运行时保留同一个窗口，
// 只在最后一步恢复隐藏状态。每次只向宿主提交下一步，不预先派发后续点击。
// 使用透明 Proxy 透传所有链式方法，不维护方法白名单，避免漏掉原型方法或未来新增 API。
function createBrowser(api, signal) {
  const steps = [];
  const chain = new Proxy(
    {},
    {
      get(target, key) {
        if (key === "run")
          return (options) => execute(api, steps.splice(0), options, signal);
        if (
          typeof key !== "string" ||
          key === "then" ||
          key === "catch" ||
          key === "finally" ||
          key === "toJSON" ||
          key in Object.prototype
        )
          return Reflect.get(target, key);
        return (...args) => {
          steps.push([key, args]);
          return chain;
        };
      },
    }
  );
  return chain;
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
  });
}

async function execute(api, steps, options, signal) {
  signal.throwIfAborted();
  const batches = [];
  let depth = 0;
  let closing = false;
  for (const step of steps) {
    const [name] = step;
    if (!depth && !closing) batches.push([]);
    if (name === "hide") closing = true;
    batches.at(-1).push(step);
    if (name === "when") depth++;
    if (name === "end" || name === "endWhen") depth = Math.max(0, depth - 1);
  }
  // 如果后续步骤的方法不能直接在 api.ubrowser 上启动（仅挂在 goto() 返回对象上），
  // 回退为整条链一次性提交给宿主，避免分步时出现 xxx is not a function。
  const canStep =
    batches.length <= 1 ||
    batches.every((batch) =>
      batch.every(
        ([key, values]) =>
          (key === "wait" && typeof values[0] === "number") ||
          typeof api.ubrowser?.[key] === "function"
      )
    );
  const runBatches = canStep ? batches : [steps];
  const hidden = options?.show === false;
  let id = typeof options === "number" ? options : null;
  let args = options;
  let pending;
  const stop = () => {
    if (pending?.abort) pending.abort();
    else pending?.stop?.();
  };
  signal.addEventListener("abort", stop, { once: true });
  try {
    const results = [];
    if (!runBatches.length) runBatches.push([]);
    if (hidden && runBatches.length > 1)
      args = { ...options, show: true, opacity: 0 };
    for (const [index, batch] of runBatches.entries()) {
      signal.throwIfAborted();
      const last = index === runBatches.length - 1;
      const [name, [arg]] = batch[0] || ["", []];
      if (!last && id != null && name === "wait" && typeof arg === "number") {
        await wait(arg, signal);
        continue;
      }
      let browser = api.ubrowser;
      for (const [key, values] of batch) {
        if (typeof browser?.[key] !== "function") {
          throw new TypeError(`utools.ubrowser.${key} is not a function`);
        }
        browser = browser[key](...values);
      }
      if (hidden && last && index && typeof browser?.hide === "function")
        browser = browser.hide();
      pending = args === undefined ? browser.run() : browser.run(args);
      const output = await pending;
      pending = null;
      if (last) {
        id = null;
        signal.throwIfAborted();
        return results.concat(output);
      }
      const instance = output.at(-1);
      if (instance?.id == null) throw Error("浏览器已关闭，停止后续操作");
      args = id = instance.id;
      results.push(...output.slice(0, -1));
    }
  } finally {
    signal.removeEventListener("abort", stop);
    if (hidden && id != null && typeof api.ubrowser?.hide === "function")
      await api.ubrowser
        .hide()
        .run(id)
        .catch(() => {});
  }
}

module.exports = { createBrowser };
