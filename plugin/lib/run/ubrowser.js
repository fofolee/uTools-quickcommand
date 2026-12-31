// 隐藏的 uBrowser 在 run 结束时会被销毁。分步运行时保留同一个窗口，
// 只在最后一步恢复隐藏状态。每次只向宿主提交下一步，不预先派发后续点击。
function createBrowser(api, signal) {
  const steps = [];
  const chain = {};
  for (const key of Object.keys(api.ubrowser)) {
    if (key === "run") continue;
    chain[key] = (...args) => {
      steps.push([key, args]);
      return chain;
    };
  }
  chain.run = (options) => execute(api, steps.splice(0), options, signal);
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
    if (!batches.length) batches.push([]);
    if (hidden && batches.length > 1)
      args = { ...options, show: true, opacity: 0 };
    for (const [index, batch] of batches.entries()) {
      signal.throwIfAborted();
      const last = index === batches.length - 1;
      const [name, [arg]] = batch[0] || ["", []];
      if (!last && id != null && name === "wait" && typeof arg === "number") {
        await wait(arg, signal);
        continue;
      }
      let browser = api.ubrowser;
      for (const [key, values] of batch) {
        browser = browser[key](...values);
      }
      if (hidden && last && index) browser = browser.hide();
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
    if (hidden && id != null)
      await api.ubrowser
        .hide()
        .run(id)
        .catch(() => {});
  }
}

module.exports = { createBrowser };
