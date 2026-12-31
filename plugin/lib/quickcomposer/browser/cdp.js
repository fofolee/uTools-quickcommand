const CDP = require("chrome-remote-interface");
const { getCurrentClientPort } = require("./client");
const activity = require("../../run/asyncActivity");

// 每次调用只拥有自己的调试连接，停止时不能关闭用户的浏览器或其它任务的标签页。
async function initCDP(targetId, domains = ["Page", "Runtime", "DOM"]) {
  const signal = activity.current()?.signal;
  signal?.throwIfAborted();
  const port = await getCurrentClientPort();
  signal?.throwIfAborted();
  const client = await CDP({ target: targetId, port });
  const { Page, Runtime, Target, Network, Emulation, DOM, Fetch } = client;
  let closing;
  const connection = {
    client,
    Page,
    Runtime,
    Target,
    Network,
    Emulation,
    DOM,
    Fetch,
    signal,
    close() {
      signal?.removeEventListener("abort", stop);
      return (closing ||= client.close().catch(() => {}));
    },
  };
  function stop() {
    // 先发送页面内的取消操作，再断开此连接。
    connection.cancelPage?.();
    connection.close();
  }
  try {
    signal?.throwIfAborted();
    signal?.addEventListener("abort", stop, { once: true });
    await Promise.all(domains.map((key) => client[key].enable()));
    signal?.throwIfAborted();
    return connection;
  } catch (err) {
    await connection.close();
    throw signal?.reason || new Error("连接到浏览器失败 " + err.message);
  }
}

async function cleanupCDP(connection) {
  await connection?.close();
}

module.exports = { initCDP, cleanupCDP };
