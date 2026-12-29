import { connect } from "./proxy";
import { storage } from "./storage";
import { runtime } from "./runtime";
import lodashM from "../../plugin/lib/shared/lodashMini";
import { createHost } from "./host";
import { installApis } from "./apis";

// Install before loading the catalog, which reads synchronous platform defaults.
export async function install() {
  const proxy = new URLSearchParams(location.search).has("proxy");
  const supplied = (proxy ? /^#([a-f0-9]{96})$/ : /^#([a-f0-9]{64})$/).exec(
    location.hash
  )?.[1];
  const sessionKey = proxy ? "qc-proxy" : "qc-token";
  const token = supplied || sessionStorage.getItem(sessionKey);
  if (supplied)
    history.replaceState(null, "", location.pathname + location.search);
  async function call(method, ...args) {
    if (!token) throw Error("请用 dev:web 输出的会话地址连接插件");
    const response = await fetch("http://127.0.0.1:18913/rpc", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify({ method, args }),
      signal: AbortSignal.timeout(30000),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    return data.result;
  }
  function sync(method, ...args) {
    const req = new XMLHttpRequest();
    req.open("POST", "http://127.0.0.1:18913/rpc", false);
    req.setRequestHeader("Content-Type", "application/json");
    req.setRequestHeader("Authorization", "Bearer " + token);
    req.send(JSON.stringify({ method, args }));
    const data = JSON.parse(req.responseText);
    if (req.status !== 200) throw Error(data.error);
    return data.result;
  }
  let host;
  if (token) {
    sessionStorage.setItem(sessionKey, token);
    try {
      host = await call("host");
    } catch (e) {
      console.warn("插件未连接", e);
    }
  }
  const scratch = new URLSearchParams(location.search).has("scratch");
  const key = "qc_key_webdebug";
  let saved = scratch ? await call("scratch.get") : null;
  const linked =
    host && !scratch && !new URLSearchParams(location.search).has("local");
  const snapshot = linked ? await call("commands.snapshot") : undefined;
  if (host) {
    [host.system, host.displays] = await Promise.all(
      ["system.snapshot", "displays.snapshot"].map((method) =>
        call(method).catch(() => null)
      )
    );
  }
  const { replace, ...store } = storage(snapshot);
  async function refresh() {
    const next = await call("commands.snapshot");
    replace(next);
    window.dispatchEvent(new CustomEvent("qc:mcp-changed"));
    window.qcWeb.count = next.docs.length;
    return next.docs.length;
  }
  const { hostApi, platform, enter, events } = createHost(host, call, store);
  if (scratch)
    hostApi.db = {
      get: (id) => (id === key && saved ? { _id: id, data: saved } : null),
      put(doc) {
        if (doc._id !== key) throw Error("仅支持测试草稿");
        saved = doc.data;
        return { ok: true };
      },
      allDocs: (prefix) =>
        saved && key.startsWith(prefix) ? [hostApi.db.get(key)] : [],
    };
  window.lodashM = lodashM;
  window.processPlatform = platform;
  window.utools = hostApi;
  const files = installApis(hostApi, host);
  const remote = proxy ? connect(call, sync) : null;
  if (remote) {
    // Filter the same privileged members as the desktop facade without
    // cloning remote objects or eagerly invoking their getters.
    const full = window.utools;
    const excluded = new Set([
      "db",
      "dbStorage",
      "dbCryptoStorage",
      "removeFeature",
      "setFeature",
      "onDbPull",
      "fetchUserServerTemporaryToken",
      "isPurchasedUser",
      "openPurchase",
      "getUserServerTemporaryToken",
      "openPayment",
      "fetchUserPayments",
      "onPluginEnter",
      "onPluginOut",
      "onMainPush",
      "createBrowserWindow",
      "team",
    ]);
    window.getuToolsLite = () =>
      Object.freeze(
        Object.defineProperties(
          {},
          Object.fromEntries(
            Object.entries(Object.getOwnPropertyDescriptors(full)).filter(
              ([key]) => !excluded.has(key)
            )
          )
        )
      );
    // Keep the browser's own lifecycle and working copies separate from the
    // desktop window. The original roots remain available on qcWeb.remote.
    for (const [name, root] of Object.entries(remote)) {
      const target = window[name];
      for (const [key, desc] of Object.entries(
        Object.getOwnPropertyDescriptors(root)
      )) {
        if (
          name === "utools" &&
          (/^(on|setSubInput|removeSubInput|subInput|redirect|outPlugin|hideMainWindow|showMainWindow|setExpendHeight)/.test(
            key
          ) ||
            key in store)
        )
          continue;
        if (name === "quickcommand" && ["userData", "enterData"].includes(key))
          continue;
        Object.defineProperty(target, key, desc);
      }
    }
  }
  Object.assign(window, runtime());
  window.qcWeb = {
    remote,
    files,
    call,
    host,
    scratch,
    enter,
    events,
    count: snapshot?.docs.length,
    refresh,
    flush: () => call("scratch.put", saved),
  };
}
