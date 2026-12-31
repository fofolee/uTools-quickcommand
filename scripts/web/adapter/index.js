import { installPreload } from "./preload";
import { session } from "./session";
import { connect } from "./proxy";
import { storage } from "./storage";
import { runtime } from "./runtime";
import lodashM from "../../../plugin/lib/shared/lodashMini";
import { createHost } from "./host";
import { installApis } from "./apis";

// Install before loading the catalog, which reads synchronous platform defaults.
export async function install() {
  const { proxy, binding } = await session();
  async function call(method, ...args) {
    if (!binding) throw Error("当前为离线模式");
    const response = await fetch("/__qc/rpc", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + binding,
      },
      body: JSON.stringify({ method, args }),
      signal: AbortSignal.timeout(method === "objects.wait" ? 310000 : 30000),
      keepalive: method === "objects.close",
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    return data.result;
  }
  function sync(method, ...args) {
    const req = new XMLHttpRequest();
    req.open("POST", "/__qc/rpc", false);
    req.setRequestHeader("Content-Type", "application/json");
    req.setRequestHeader("Authorization", "Bearer " + binding);
    req.send(JSON.stringify({ method, args }));
    const data = JSON.parse(req.responseText);
    if (req.status !== 200) throw Error(data.error);
    return data.result;
  }
  let host;
  if (binding) {
    // The detached renderer observes a rotated host token asynchronously.
    for (let i = 0; i < 12; i++) {
      try {
        host = await call("host");
        break;
      } catch (e) {
        if (i === 11)
          throw Error(
            "无法连接快捷命令开发版，请保持插件后台运行并刷新。" + e.message
          );
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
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
  if (host && !proxy && !scratch) host.user = await call("account.snapshot");
  const remote = proxy ? connect(call, sync) : null;
  const { replace, ...store } = storage(
    snapshot,
    linked ? remote?.utools.dbStorage : undefined
  );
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
  const files = installApis(hostApi, remote?.preload);
  Object.assign(window, runtime());
  if (remote) {
    // Filter the same privileged members as the desktop facade without
    // cloning remote objects or eagerly invoking their getters.
    const full = window.utools;
    const { filterLite } = window.getuToolsLite;
    window.getuToolsLite = () => {
      const descriptors = Object.getOwnPropertyDescriptors(full);
      return Object.freeze(
        Object.defineProperties({}, filterLite(descriptors))
      );
    };
    // Keep the browser's own lifecycle and working copies separate from the
    // desktop window. The original roots remain available on qcWeb.remote.
    const localKeys = new Set([
      "onPluginEnter",
      "onPluginDetach",
      "onPluginOut",
      "onMainPush",
      "onScheduleTrigger",
      "setSubInput",
      "setSubInputValue",
      "removeSubInput",
      "subInputFocus",
      "subInputBlur",
      "subInputSelect",
      "redirect",
      "outPlugin",
      "hideMainWindow",
      "showMainWindow",
      "setExpendHeight",
      ...Object.keys(store),
    ]);
    for (const [name, root] of Object.entries(remote)) {
      if (name === "preload") continue;
      const target = window[name];
      for (const [key, desc] of Object.entries(
        Object.getOwnPropertyDescriptors(root)
      )) {
        if (name === "utools" && localKeys.has(key)) continue;
        if (name === "quickcommand" && ["userData", "enterData"].includes(key))
          continue;
        Object.defineProperty(target, key, desc);
      }
    }
  }
  // 在一次宿主调用内核实整个 API 目录，避免逐个属性跨窗口同步查询。
  if (remote?.preload?.qcMcp) {
    const local = window.qcMcp.call;
    window.qcMcp.call = (name, ...args) =>
      name === "qc_script_guide" || name === "qc_api"
        ? remote.preload.qcMcp.call(name, args[0])
        : local(name, ...args);
  }
  installPreload(remote?.preload);
  if (!window.openCommandDock)
    window.openCommandDock = () => {
      throw Error("请运行 npm run dev:proxy，打开开发版插件后刷新本页");
    };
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
