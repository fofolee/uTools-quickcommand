import { Notify } from "quasar";
import plugin from "../../../plugin/plugin.json";
export function createHost(host, call, store) {
  const platform =
    host?.platform ||
    (/Mac/.test(navigator.platform)
      ? "darwin"
      : /Win/.test(navigator.platform)
      ? "win32"
      : "linux");
  const events = {};
  const on = (name) => (fn) => {
    events[name] = fn;
  };
  const enter = (code = "configuration", payload = "", type = "text") => {
    const data = { code, payload, type, from: "redirect" };
    return events.enter?.(data);
  };
  const display = () => ({
    id: 1,
    scaleFactor: devicePixelRatio,
    bounds: { x: 0, y: 0, width: screen.width, height: screen.height },
    workArea: {
      x: 0,
      y: 0,
      width: screen.availWidth,
      height: screen.availHeight,
    },
  });
  const transform = (f) => (v) =>
    Object.fromEntries(
      Object.entries(v).map(([k, n]) => [k, Math.round(f(n))])
    );
  let sub;
  const hostApi = {
    ...store,
    isDev: () => true,
    isWindows: () => platform === "win32",
    isMacOS: () => platform === "darwin",
    isMacOs: () => platform === "darwin",
    isLinux: () => platform === "linux",
    getAppName: () => "uTools",
    getPluginTempPath: () => "/temp",
    getPath: (key) => "/" + key,
    getPluginLocalDataPath: () => "/plugin",
    getNativeId: () => "web-local",
    getAppVersion: () => host?.version || "8.0.0",
    getWindowType: () => "detach",
    isDarkColors: () =>
      host?.dark ?? matchMedia("(prefers-color-scheme: dark)").matches,
    getUser: () => host?.user || null,
    fetchUserPayments: async () => (host?.user ? call("account.products") : []),
    allAiModels: async () => (host ? call("utools.allAiModels") : []),
    onPluginEnter: on("enter"),
    onPluginDetach: on("detach"),
    onPluginOut: on("out"),
    onMainPush: (search, select) => Object.assign(events, { search, select }),
    redirect: (target, payload) => {
      const cmd = Array.isArray(target) ? target.at(-1) : target;
      const feature = [...plugin.features, ...hostApi.getFeatures()].find(
        (f) => f.code === cmd || f.cmds?.includes(cmd)
      );
      if (!feature) return false;
      enter(feature.code, payload);
      return true;
    },
    outPlugin: () => {
      events.out?.();
      return enter();
    },
    showMainWindow: () => window.focus(),
    hideMainWindow: () => false,
    setExpendHeight: () => false,
    showNotification: (message) =>
      Notify.create({
        message: String(message),
        position: "top",
        timeout: 2200,
      }),
    getPrimaryDisplay: () => host?.displays?.primary || display(),
    getAllDisplays: () => host?.displays?.all || [display()],
    getDisplayMatching: display,
    getDisplayNearestPoint: display,
    dipToScreenPoint: transform((n) => n * devicePixelRatio),
    dipToScreenRect: transform((n) => n * devicePixelRatio),
    screenToDipPoint: transform((n) => n / devicePixelRatio),
    screenToDipRect: transform((n) => n / devicePixelRatio),
    shellOpenExternal: (link) => {
      const url = new URL(link);
      if (!["https:", "http:", "mailto:"].includes(url.protocol))
        throw Error("仅支持网页和邮件链接");
      window.open(url.href, "_blank", "noopener,noreferrer");
    },
    copyText: (text) => navigator.clipboard.writeText(String(text)),
    getFileIcon: () => "/logo/quickcommand.png",
    setSubInput(fn, placeholder = "", focus = true) {
      sub?.remove();
      sub = document.createElement("input");
      sub.placeholder = placeholder;
      sub.style.cssText =
        "position:fixed;top:6px;left:25%;width:50%;padding:8px;z-index:99999;background:Canvas;color:CanvasText;border:1px solid #009688;border-radius:8px";
      sub.oninput = () => fn({ text: sub.value });
      document.body.append(sub);
      if (focus) sub.focus();
      return true;
    },
    subInputFocus: () => sub?.focus(),
    subInputBlur: () => sub?.blur(),
    subInputSelect: () => sub?.select(),
    removeSubInput: () => {
      sub?.remove();
      sub = null;
    },
    setSubInputValue: (v) => {
      if (sub) {
        sub.value = v;
        sub.oninput();
      }
    },
    findInPage: (text) => window.find(text),
    stopFindInPage: () => getSelection()?.removeAllRanges(),
    get ubrowser() {
      const steps = [];
      const chain = { run: () => call("utools.ubrowser", steps.splice(0)) };
      for (const method of ["goto", "wait", "value", "check", "click"])
        chain[method] = (...args) => {
          steps.push([method, ...args]);
          return chain;
        };
      return chain;
    },
  };
  return { hostApi, platform, enter, events };
}
