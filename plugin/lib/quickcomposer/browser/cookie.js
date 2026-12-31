const { initCDP, cleanupCDP } = require("./cdp");
const { searchTarget } = require("./tabs");

const setCookie = async (tab, cookies, options = {}) => {
  const target = await searchTarget(tab);
  const connection = await initCDP(target.id);
  const { Network, Page } = connection;
  try {
    const { frameTree } = await Page.getFrameTree();
    const url = frameTree.frame.url;

    for (const cookie of cookies) {
      await Network.setCookie({
        name: cookie.name,
        value: cookie.value,
        domain: options.domain || url.split("/")[2],
        path: options.path || "/",
        secure: options.secure || false,
        expires: options.expires
          ? Math.floor(Date.now() / 1000) + options.expires * 3600
          : undefined,
      });
    }
  } finally {
    await cleanupCDP(connection);
  }
};

const getCookie = async (tab, name) => {
  const target = await searchTarget(tab);
  const connection = await initCDP(target.id);
  try {
    const { cookies } = await connection.Network.getCookies();
    if (!name) return cookies;
    return cookies.find((cookie) => cookie.name === name);
  } finally {
    await cleanupCDP(connection);
  }
};

async function deleteCookie(tab, name) {
  if (typeof name !== "string" || !name) throw Error("请指定 Cookie 名称");
  const target = await searchTarget(tab);
  const session = await initCDP(target.id);
  try {
    const { frameTree } = await session.Page.getFrameTree();
    await session.Network.deleteCookies({ name, url: frameTree.frame.url });
  } finally {
    await cleanupCDP(session);
  }
}

module.exports = {
  deleteCookie,
  setCookie,
  getCookie,
};
