const { initCDP, cleanupCDP } = require("./cdp");
const { searchTarget } = require("./tabs");

const getUrl = async (tab) => {
  const target = await searchTarget(tab);
  const connection = await initCDP(target.id);
  try {
    const { frameTree } = await connection.Page.getFrameTree();
    return frameTree.frame.url;
  } finally {
    await cleanupCDP(connection);
  }
};

const setUrl = async (tab, url) => {
  const target = await searchTarget(tab);
  const connection = await initCDP(target.id);
  let cancel;
  try {
    const { Page, signal } = connection;
    connection.cancelPage = () => Page.stopLoading().catch(() => {});
    const loaded = new Promise((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal?.addEventListener("abort", cancel, { once: true });
      Page.loadEventFired(resolve);
      connection.client.once("disconnect", () =>
        reject(signal?.reason || Error("连接已断开"))
      );
    });
    await Promise.all([Page.navigate({ url }), loaded]);
  } finally {
    connection.signal?.removeEventListener("abort", cancel);
    await cleanupCDP(connection);
  }
};

module.exports = {
  getUrl,
  setUrl,
};
