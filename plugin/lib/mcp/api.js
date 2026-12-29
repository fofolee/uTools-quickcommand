// 只探测类型索引中的已知路径，不调用 API，不向模型返回宿主对象或属性值。
const guide =
  "命令不可访问插件数据库、用户与会员信息、支付、本地加密和插件私有目录，也不能管理动态功能、定时任务、宿主事件或注册 MCP 工具。优先用 quickcommand 做弹窗、解析和用户数据存储，用 utools 做系统交互、剪贴板和 ubrowser 自动化，用 quickcomposer 做数据转换、文件和编排操作。electron 仅支持宿主提供的部分模块。普通计算用 JS。需要这些能力时先用 qc_api 传 query 搜索，再传 name 核对签名和可用性。以上指 program=quickcommand；普通 HTML iframe 注入 quickcommand 和精简版 utools；桌面组件 HTML 额外不包含主窗口弹窗（showInputBox/showButtonBox/showConfirmBox/showTextArea/showSelectList/updateSelectList/showWaitButton/closeWaitButton/listenKeydown/removeListener）、sleep 和 enterData/payload，如需弹窗请用 showSystem*Box 或 showProcessBar，执行系统命令可用 quickcommand.runCode，也保留 loadRemoteScript 与 userData；外部解释器没有这些全局对象。";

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
  for (const [name, entry] of Object.entries(require("./apiIndex.json"))) {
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
      .map(({ name, description }) => ({ name, description })),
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
    guide,
    note: "可用性仅表示当前环境存在该成员，调用还受系统、宿主权限和上下文限制。",
  };
}
module.exports = { search, get, environment, guide };
