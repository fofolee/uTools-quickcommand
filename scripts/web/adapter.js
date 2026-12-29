import lodashM from "../../plugin/lib/lodashMini";
import string from "../../plugin/lib/quickcomposer/data/string";

// Install before loading the catalog, which reads synchronous platform defaults.
export async function install() {
  const token = location.hash.slice(1) || sessionStorage.getItem("qc-token");
  if (location.hash)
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
  let host;
  if (token) {
    sessionStorage.setItem("qc-token", token);
    try {
      host = await call("host");
    } catch (e) {
      console.warn("插件未连接", e);
    }
  }
  const scratch = new URLSearchParams(location.search).has("scratch");
  const key = "qc_key_webdebug";
  let saved = scratch ? await call("scratch.get") : null;
  const getItem = (key) => JSON.parse(localStorage.getItem("qc:" + key));
  const setItem = (key, value) =>
    localStorage.setItem("qc:" + key, JSON.stringify(value));
  const db = {
    get: (id) =>
      scratch && id === key ? saved && { _id: id, data: saved } : getItem(id),
    put(doc) {
      if (scratch && doc._id === key) saved = doc.data;
      else setItem(doc._id, doc);
      return { ok: true };
    },
    allDocs(prefix) {
      if (scratch) return saved && key.startsWith(prefix) ? [db.get(key)] : [];
      return Object.keys(localStorage)
        .filter((k) => k.startsWith("qc:" + prefix))
        .map((k) => getItem(k.slice(3)));
    },
  };
  const platform = host?.platform;
  window.lodashM = {
    ...lodashM,
    cloneDeep: (value) => JSON.parse(JSON.stringify(value)),
  };
  window.processPlatform = platform;
  window.joinPath = (...parts) => parts.join(platform === "win32" ? "\\" : "/");
  window.utools = {
    db,
    dbStorage: { getItem, setItem },
    getFeatures: () => [],
    removeFeature() {},
    setFeature() {},
    isWindows: () => platform === "win32",
    isMacOS: () => platform === "darwin",
    isLinux: () => platform === "linux",
    getPath: (key) => (key === "desktop" ? host?.desktop || "" : ""),
    getAppVersion: () => host?.version,
    isDarkColors: () => !!host?.dark,
    get ubrowser() {
      const steps = [];
      const chain = { run: () => call("utools.ubrowser", steps) };
      for (const method of ["goto", "wait", "value", "check", "click"])
        chain[method] = (...args) => {
          steps.push([method, ...args]);
          return chain;
        };
      return chain;
    },
  };
  window.quickcommand = {
    enterData: { type: "text", payload: "" },
    asyncSleep: (ms) => call("quickcommand.asyncSleep", ms),
    showMessageBox: (message) => window.alert(message),
  };
  window.quickcomposer = { data: { string } };
  window.qcWeb = {
    call,
    host,
    scratch,
    flush: () => call("scratch.put", saved),
  };
}
