const { WIDGET_BLOCKED_APIS } = require("../quickcommand/profile");

const summary = (entry) => entry.docs[0]?.split("\n")[0];

// 只展示当前宿主可用的成员。默认按命名空间列调用形式，类型与示例按需查询。
function scriptGuide({ includeSchema, detail = "catalog", language } = {}) {
  const root = runtime();
  const index = require("./apiIndex.json");
  const signatures = [];
  const groups = new Map();
  for (const [name, entry] of Object.entries(index)) {
    if (!entry.method && !["quickcommand.payload", "quickcommand.enterData"].includes(name)) continue;
    if (language === "html" && !/^(quickcommand\.|utools\.|quickcomposer\.system\.os\.)/.test(name)) continue;
    if (!available(root, name, entry)) continue;
    const prefix = name.slice(0, name.lastIndexOf("."));
    if (!groups.has(prefix)) groups.set(prefix, []);
    const lines = groups.get(prefix);
    if (detail === "full") {
      signatures.push(...entry.signatures);
      if (language === "html") lines.push(name.slice(prefix.length + 1) + " " + summary(entry));
    } else if (detail === "names") {
      lines.push(name.slice(prefix.length + 1));
    } else if (detail !== "namespaces") {
      lines.push(entry.calls.join(" / ") + " " + summary(entry));
    }
  }
  const catalog = [...groups].map(([prefix, lines]) =>
    detail === "namespaces" ? prefix :
    detail === "names" ? prefix + " → " + lines.join(",") :
    prefix + "\n" + lines.join("\n")
  ).join("\n");
  return {
    constraints: [
      "优先使用当前环境的 API，尤其是 quickcomposer 的分类模块。目录按命名空间分组，? 表示可选参数。需要参数类型或返回值时用 qc_api({names:[完整名称]}) 批量查签名，示例和字段说明用 qc_api({name:完整名称})，搜索用 query。不可访问插件数据库、支付、会员、动态功能、定时任务、宿主事件和 MCP 注册接口。",
      "program=quickcommand 使用完整目录，包括 quickcommand、精简 utools、quickcomposer、受支持的 electron 模块。可用 fs、path、os、axios、require，平台用 os.platform()，不要依赖 process。",
      "program=html 直接写 HTML，output=html。页面可用 quickcommand 和精简 utools，没有 require、Node 全局对象、electron 或完整 quickcomposer。外部解释器脚本没有插件全局对象。",
      "桌面组件是带 widget 配置的 HTML，额外可用 quickcomposer.system.os 下的只读接口。不可用的 quickcommand 成员为 " + WIDGET_BLOCKED_APIS.join("、") + "。弹窗用 showSystem*Box。",
    ].join("\n"),
    ...(!includeSchema && {
      command: require("../ai/commandGuide").script,
      widget: require("../ai/widgetGuide"),
    }),
    usage: [
      "QuickCommand 异步代码用 (async () => { ... })() 作为最终表达式，await 异步接口，禁止顶层 await 和 return。用 console.log 输出结果。",
      "quickcommand.userData.put 的值在前、键在后，结构化数据用 JSON.stringify 写入，读取时处理空值。",
      "持续采集优先用现有只读 API 或事件订阅。需要外部程序持续输出时，用 quickcommand.spawn(code,{language,onData,onError,onExit}) 启动一次，按块解码后自行处理跨块行。task.kill() 主动停止，组件刷新或关闭会自动清理。单次脚本用 await quickcommand.runCode(code,{language})，返回标准输出字符串。避免定时重复启动解释器。",
    ],
    ...(detail === "full" && { signatures }),
    ...((detail !== "full" || language === "html") && { catalog }),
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
        description: summary(entry) || entry.signatures[0],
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
