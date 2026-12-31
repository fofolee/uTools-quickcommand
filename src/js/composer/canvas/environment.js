import { computed, reactive, ref, shallowRef, watch } from "vue";

const labels = {
  swift: "Swift 自动化工具",
  recorder: "桌面录制",
  window: "窗口控制",
  automation: "界面自动化",
  sendmessage: "控件消息",
  monitor: "系统监控",
  process: "进程管理",
  registry: "注册表",
  service: "系统服务",
  software: "软件管理",
  utils: "系统工具",
  explorer: "资源管理器",
};
const permissions = {
  accessibility: ["辅助功能", "窗口控件、菜单和桌面录制"],
  input: ["输入监控", "桌面录制"],
  screen: ["屏幕录制", "OCR 点击窗口文字"],
};
export function categoryFor(platform) {
  return { darwin: "Mac自动化", win32: "Win自动化" }[platform];
}

export function requirements(platform, target) {
  if (!categoryFor(platform)) return;
  const mac = platform === "darwin";
  if (target === "all")
    return { all: true, permissions: mac ? Object.keys(permissions) : [] };
  if (target === "record")
    return {
      feature: mac ? "swift" : "recorder",
      permissions: mac ? ["accessibility", "input"] : [],
    };
  const op = target?.op || target?.definition || "";
  if (!mac && op.startsWith("quickcomposer.windows.")) {
    const feature = op.split(".")[2];
    return {
      feature: feature === "browser" ? "automation" : feature,
      permissions: [],
    };
  }
  if (!mac || !op.startsWith("quickcomposer.macos.")) return;
  const action = op.slice("quickcomposer.macos.".length);
  const needed = [];
  if (
    (action.startsWith("tools.") &&
      !["tools.spotlight", "tools.listApplications"].includes(action)) ||
    [
      "app.getWindows",
      "app.getFrontmost",
      "app.getRunningApps",
      "app.minimize",
      "app.maximize",
      "system.lockScreen",
    ].includes(action) ||
    (action === "app.launch" && target.inputs?.[1]?.value)
  )
    needed.push("accessibility");
  if (action === "tools.clickText") needed.push("screen");
  return { feature: "swift", permissions: needed };
}

// A cached executable can still run if the compiler was removed later.
export function report(data, needs) {
  if (!needs || !data) return [];
  if (data.error)
    return [{ level: "warn", title: "环境检测失败", message: data.error }];
  const mac = data.platform === "darwin";
  const rows = [];
  const features = needs.all ? Object.keys(data.features) : [needs.feature];
  const compiler = mac ? "Xcode / Command Line Tools" : ".NET Framework";
  const missing = features.some((key) => !data.features[key]?.cached);
  if (needs.all || (missing && !data.compiler)) {
    rows.push({
      title: compiler,
      level: data.compiler ? "ok" : missing ? "warn" : "info",
      message: data.compiler
        ? mac
          ? "Swift 编译器可用"
          : "C# 编译器可用 · " + data.compiler
        : mac
        ? "未找到 Swift 编译器。请在终端运行 xcode-select --install，按提示安装后重新检测。"
        : "未找到 C# 编译器。请在 Windows 功能中启用 .NET Framework，必要时安装或修复 4.x 版本。",
      action: data.compiler ? null : mac ? "copy" : "framework",
    });
  }
  for (const key of features) {
    const feature = data.features[key];
    const title = labels[key] || key;
    if (!feature) {
      rows.push({ level: "warn", title, message: "无法确定模块状态" });
      continue;
    }
    if (feature.preparing) {
      rows.push({
        level: "info",
        title,
        message: "正在后台编译" + title + "，可以继续配置节点。",
      });
      continue;
    }
    if (feature.cached) rows.push({ level: "ok", title, message: "已编译" });
    else if (feature.issue)
      rows.push({
        level: "warn",
        title,
        message: feature.issue,
        action: feature.issue.includes(".dll") ? "framework" : null,
      });
    else if (data.compiler)
      rows.push({
        level: "info",
        title,
        message: needs.all
          ? "首次使用时自动编译"
          : "首次使用会在本机自动编译，预计需要数秒。",
      });
    else if (needs.all)
      rows.push({ level: "warn", title, message: "缺少编译环境" });
  }
  for (const key of needs.permissions) {
    const [title, usage] = permissions[key];
    const granted = data.permissions?.[key];
    rows.push({
      level: granted === true ? "ok" : "warn",
      title,
      message:
        granted === true
          ? "已允许 · " + usage
          : granted === false
          ? "请在系统设置中允许 uTools 使用" +
            title +
            "。" +
            (needs.all ? "用于" + usage + "。" : "")
          : "无法读取授权状态，请在系统设置中确认。",
      action: granted === true ? null : key,
    });
  }
  return rows;
}

const building = reactive(new Set());
const failures = reactive(new Map());
function prepare(data, key) {
  const feature = data?.features?.[key];
  const api = window.quickcomposer?.environment;
  if (
    !feature ||
    feature.cached ||
    feature.issue ||
    !data.compiler ||
    building.has(key) ||
    failures.has(key) ||
    !api?.prepare
  )
    return;
  building.add(key);
  Promise.resolve()
    .then(() => api.prepare(key))
    .then(() => {
      const current = snapshot.value;
      if (current?.features?.[key] && !current.features[key].cached) {
        snapshot.value = {
          ...current,
          features: { ...current.features, [key]: { cached: true } },
        };
      }
    })
    .catch((e) => failures.set(key, e.message || String(e)))
    .finally(() => building.delete(key));
}
const snapshot = shallowRef(null),
  checking = ref(false);
let checkedAt = 0,
  pending,
  users = 0;
export function checkEnvironment(force = false) {
  if (pending) return pending;
  if (
    !force &&
    Date.now() - checkedAt < 30000 &&
    snapshot.value?.platform === window.processPlatform
  )
    return;
  checking.value = true;
  pending = Promise.resolve()
    .then(async () => {
      const api = window.quickcomposer?.environment;
      if (!api?.check)
        throw Error("请在 uTools 中重新打开快捷命令以加载环境检测。");
      const data = await api.check();
      if (!data?.features || data.platform !== window.processPlatform)
        throw Error("未获取到当前系统的环境信息");
      snapshot.value = data;
    })
    .catch((e) => {
      snapshot.value = {
        platform: window.processPlatform,
        error: e.message || String(e),
      };
    })
    .finally(() => {
      checkedAt = Date.now();
      checking.value = false;
      pending = null;
    });
  return pending;
}
function refresh() {
  failures.clear();
  return checkEnvironment(true);
}
function built() {
  if (pending) pending.then(() => checkEnvironment(true));
  else checkEnvironment(true);
}
function subscribe() {
  if (++users === 1) {
    window.addEventListener("focus", refresh);
    window.addEventListener("qc-automation-built", built);
  }
  checkEnvironment();
}
function unsubscribe() {
  if (--users === 0) {
    window.removeEventListener("focus", refresh);
    window.removeEventListener("qc-automation-built", built);
  }
}
export function useEnvironment(target) {
  const needs = computed(() => requirements(window.processPlatform, target()));
  const active = computed(() => !!needs.value);
  watch(
    active,
    (on, _, cleanup) => {
      if (!on) return;
      subscribe();
      cleanup(unsubscribe);
    },
    { immediate: true }
  );
  // The palette alone only inspects the environment. Prepare when a real node or recorder opens.
  watch(
    [snapshot, needs],
    ([data, request]) => {
      if (request?.feature) prepare(data, request.feature);
    },
    { immediate: true }
  );
  const preparing = computed(() =>
    needs.value?.all ? building.size > 0 : building.has(needs.value?.feature)
  );
  const rows = computed(() => {
    const data = snapshot.value;
    if (!data?.features || (!building.size && !failures.size))
      return report(data, needs.value);
    const features = { ...data.features };
    for (const [key, item] of Object.entries(features)) {
      if (!item.cached)
        features[key] = {
          ...item,
          preparing: building.has(key),
          issue: item.issue || failures.get(key),
        };
    }
    return report({ ...data, features }, needs.value);
  });
  return { active, rows, checking, preparing, refresh };
}
