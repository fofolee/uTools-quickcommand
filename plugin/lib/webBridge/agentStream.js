// 按需拉取累积的文本。终包和最后一块一起交付，不依赖 RPC 通知队列的时序或容量。
module.exports = function agentStream(send, controller, messages, tools, config, target) {
  let text = "", end, wake;
  const push = (chunk) => {
    text += chunk;
    wake?.();
  };
  const done = send(messages, tools, config, controller.signal, push, target)
    .then(
      result => { end = { result }; },
      ({ message, name, unsupportedUsage, retryMs, contextExceeded }) => {
        end = { error: { message, name, unsupportedUsage, retryMs, contextExceeded } };
      }
    )
    .finally(() => wake?.());
  return {
    done,
    reader: {
      abort: () => controller.abort(),
      async read() {
        if (end === null) throw Error("模型流已结束");
        if (!text && !end) await new Promise(resolve => { wake = resolve; });
        wake = null;
        const chunk = text;
        text = "";
        const packet = { chunk, ...end };
        if (end) end = null;
        return packet;
      },
    },
  };
};
