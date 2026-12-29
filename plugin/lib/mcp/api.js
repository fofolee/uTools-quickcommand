// 只探测类型索引中的已知路径，不调用 API，不向模型返回宿主对象或属性值。
const guide =
  "可按宿主支持情况使用 utools.getUser、getPluginLocalDataPath、getPluginTempPath、localEncrypt 和 localDecrypt。命令不可访问插件数据库、支付和会员管理接口，也不能管理动态功能、定时任务、宿主事件或注册 MCP 工具。优先用 quickcommand 做弹窗、解析和用户数据存储，用 utools 做系统交互、剪贴板和 ubrowser 自动化，用 quickcomposer 做数据转换、文件和编排操作。electron 仅支持宿主提供的部分模块。普通计算用 JS。脚本指南中已有的签名可直接使用。缺少接口才用 qc_api，合并关键词搜索或用 names 批量查询。以上指 program=quickcommand；普通 HTML iframe 注入 quickcommand 和精简版 utools；桌面组件 HTML 额外不包含主窗口弹窗（showInputBox/showButtonBox/showConfirmBox/showTextArea/showSelectList/updateSelectList/showWaitButton/closeWaitButton/listenKeydown/removeListener）、sleep 和 enterData/payload，如需弹窗请用 showSystem*Box 或 showProcessBar，执行系统命令可用 quickcommand.runCode，也保留 loadRemoteScript 与 userData；外部解释器没有这些全局对象。";

// 这里只选高频入口，不复制签名。新增 API 请补充类型声明并运行
// scripts/buildApiIndex.cjs；普通接口自动进入 qc_api，无需加入此列表。
const commonApis = [
  "quickcommand.runCode",
  "quickcommand.downloadFile",
  "quickcommand.showSelectList",
  "quickcommand.payload",
  "quickcommand.enterData",
  "quickcommand.readClipboard",
  "utools.copyText",
  "utools.showNotification",
  "quickcommand.userData.get",
  "quickcommand.userData.put",
  "quickcommand.userData.del",
  "quickcommand.showInputBox",
  "quickcommand.showButtonBox",
  "quickcommand.showConfirmBox",
  "quickcommand.asyncSleep",
  "quickcommand.htmlParse",
  "quickcommand.markdownParse",
  "utools.getPath",
  "utools.shellOpenExternal",
  "utools.hideMainWindow",
];

function scriptGuide() {
  const root = runtime();
  const index = require("./apiIndex.json");
  const signatures = commonApis
    .filter((name) => index[name] && available(root, name, index[name]))
    .flatMap((name) => index[name].signatures);
  return {
    constraints: guide,
    usage: [
      "仅适用于 program=quickcommand。以下签名已按当前宿主核实，直接使用，不要重复查询。普通 JS 运算无需查 API。",
      "按触发规则读取 quickcommand.payload，先检查类型。异步代码用 (async () => { ... })() 作为最终表达式，await 异步接口；禁止顶层 await 和 return。可用 fs、path、os、axios、require；用 os.platform()、os.arch()，不要依赖 process。HTML 里没有 require，外部脚本请用 await quickcommand.runCode(code,{language:\"javascript\",args:[...]})。",
      "用 console.log 输出结果。output 为 clip/send/notice 时宿主会处理输出，避免重复操作。额外系统通知用 utools.showNotification。",
      "用户数据 put 的值在前、键在后，结构化数据用 JSON.stringify 写入，读取时处理空值。不要访问插件数据库。",
    ],
    signatures,
  };
}

function runtime() {
  return {
    quickcommand: window.quickcommand,
    quickcomposer: window.quickcomposer,
    utools: window.getuToolsLite(),
    get electron() {
      return require("electron");
    },
  };
}

function available(root, name, entry) {
  // 这两个属性在运行命令时按输入注入，编辑阶段没有实例值。
  if (name === "quickcommand.payload" || name === "quickcommand.enterData")
    return true;
  try {
    const value = name.split(".").reduce((obj, key) => obj?.[key], root);
    return entry.method ? typeof value === "function" : value != null;
  } catch {
    return false;
  }
}

const normalize = (text) =>
  text
    .trim()
    .toLowerCase()
    .replace(/^quickcompose(?=\.|$)/, "quickcomposer");
function search({ query, namespace, limit = 12 }) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const scope = namespace && normalize(namespace);
  if (!words.length) throw Error("请提供函数名或关键词");
  const root = runtime();
  const matches = [];
  const index = require("./apiIndex.json");
  for (const [name, entry] of Object.entries(index)) {
    const key = name.toLowerCase();
    if (scope && !key.startsWith(scope + ".")) continue;
    const doc = entry.docs.join("\n").toLowerCase();
    const score = words.reduce((total, word) => {
      if (key === word || key.endsWith("." + word)) return total + 100;
      if (key.includes(word)) return total + 30;
      if (doc.includes(word)) return total + 20;
      const chinese = /[\u4e00-\u9fff]{2}/.test(word);
      return (
        total +
        (chinese
          ? [...word].filter(
              (_, i) => i && doc.includes(word.slice(i - 1, i + 1))
            ).length
          : 0)
      );
    }, 0);
    if (score && available(root, name, entry))
      matches.push({
        name,
        description: entry.docs[0]?.split("\n")[0] || entry.signatures[0],
        score,
      });
  }
  matches.sort((a, b) => b.score - a.score);
  return {
    ok: true,
    total: matches.length,
    results: matches
      .slice(0, Math.min(40, Math.max(1, limit)))
      .map(({ name, description }) => ({
        name,
        description,
        signatures: index[name].signatures,
      })),
  };
}

function get({ name }) {
  const index = require("./apiIndex.json");
  const key = Object.keys(index).find(
    (n) => n.toLowerCase() === normalize(name)
  );
  if (!key) throw Error("索引中没有该接口，请通过 qc_api 查找完整名称");
  const entry = index[key];
  return {
    ok: true,
    name: key,
    available: available(runtime(), key, entry),
    signatures: entry.signatures,
    documentation: entry.docs.join("\n\n"),
  };
}

function lookup(params) {
  const { query, name, names } = params;
  if ([query, name, names].filter((v) => v !== undefined).length !== 1)
    throw Error("请提供 query、name 或 names 其中一项");
  if (names === undefined)
    return name === undefined ? search(params) : get(params);
  if (
    !Array.isArray(names) ||
    !names.length ||
    names.length > 12 ||
    names.some((key) => typeof key !== "string" || !key.trim())
  )
    throw Error("names 需要 1 到 12 个完整 API 名称");
  return {
    ok: true,
    results: [...new Set(names)].map((key) => {
      try {
        const { name, available, signatures } = get({ name: key });
        return { name, available, signatures };
      } catch (e) {
        return { name: key, available: false, error: e.message };
      }
    }),
  };
}

function environment() {
  const root = runtime();
  const index = require("./apiIndex.json");
  const electronModules = Object.keys(index).filter(
    (n) => /^electron\.\w+$/.test(n) && available(root, n, index)
  );
  return {
    platform: process.platform,
    utoolsVersion: root.utools.getAppVersion(),
    pluginVersion: require("../../plugin.json").version,
    nodeVersion: process.versions.node,
    electronModules,
    note: "可用性仅表示当前环境存在该成员，调用还受系统、宿主权限和上下文限制。",
  };
}
module.exports = { search, get, lookup, environment, scriptGuide };
