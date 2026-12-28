// preload 和编辑器共用默认配置、触发规则及配置校验。
const {
  getDefaultCommand,
  editableTriggers,
  isWidgetCommand,
} = require("./commandRules");
const {
  getEnabledWidgetCodes,
  setWidgetEnabled,
  removeWidgetState,
} = require("./widget/state");
const {
  finalizeCommand,
  PLATFORM_TYPES,
  OUTPUT_TYPES,
} = require("./commandConfig");
const PROGRAMS = [...Object.keys(require("./programs")), "quickcomposer"];
const utoolsFull = window.utools;
const ICON_MAX_LENGTH = 32 * 1024;
const isDefaultCommand = (code) => String(code).startsWith("default_");

const dbGet = (id) => {
  const db = utoolsFull.db.get(id);
  return db ? db.data : null;
};

const dbRemove = (id) => utoolsFull.db.remove(id);

const getActivatedCodes = () => [
  ...new Set([
    ...utoolsFull.getFeatures().map((x) => x.code),
    ...getEnabledWidgetCodes(utoolsFull),
  ]),
];

function prepare(command, current) {
  const errors = [];
  const invalid = (path, error, allow) => errors.push({ path, error, allow });
  if (!command || typeof command !== "object" || Array.isArray(command))
    return { errors: [{ path: "command", error: "命令必须是对象" }] };
  const { program, features } = command;
  if (!PROGRAMS.includes(program))
    invalid("program", "不支持的执行方式", PROGRAMS);
  if (typeof features?.explain !== "string" || !features.explain.trim())
    invalid("features.explain", "名称不能为空");
  if (
    typeof features?.icon === "string" &&
    features.icon.length > ICON_MAX_LENGTH
  )
    invalid("features.icon", "图标不能超过 32KB");
  if (
    command.tags !== undefined &&
    (!Array.isArray(command.tags) ||
      command.tags.some((t) => typeof t !== "string"))
  )
    invalid("tags", "需要字符串数组");
  if (program === "quickcomposer") {
    if (
      !Array.isArray(command.flows) ||
      !command.flows.length ||
      command.flows.some(
        (f) => !Array.isArray(f?.version === 2 ? f.nodes : f?.commands)
      )
    )
      invalid("flows", "请提供有效编排流程");
  } else if (typeof command.cmd !== "string")
    invalid("cmd", "脚本必须是字符串");
  if (errors.length) return { errors };

  const defaults = getDefaultCommand(program);
  const draft = {
    ...defaults,
    ...command,
    features: { ...defaults.features, ...features },
  };
  if (command.widget === null || command.widget === false) {
    delete draft.widget;
  } else if (command.widget !== undefined) {
    if (program !== "html") {
      return {
        errors: [{ path: "widget", error: "桌面组件仅支持 HTML 运行环境" }],
      };
    }
    draft.widget =
      command.widget === true
        ? {}
        : { ...(current?.widget || {}), ...command.widget };
    if (command.output === undefined) draft.output = "html";
  }
  const isWidget = isWidgetCommand(draft);
  draft.features.icon =
    features.icon || current?.features.icon || defaults.features.icon;
  if (features.platform === undefined && current?.features.platform?.length)
    draft.features.platform = current.features.platform;
  if (features.cmds !== undefined && !Array.isArray(features.cmds))
    return { errors: [{ path: "features.cmds", error: "触发方式必须是数组" }] };
  // 读取后仅改名时，旧名称是注册值，不应变成固定关键词。
  if (
    !isWidget &&
    current &&
    !isWidgetCommand(current) &&
    !editableTriggers(current).length &&
    command.triggerByName !== false &&
    features.cmds?.length === 1 &&
    features.cmds[0] === current.features.explain
  )
    draft.features.cmds = [];
  if (
    !isWidget &&
    command.triggerByName === true &&
    draft.features.cmds.length === 1 &&
    draft.features.cmds[0] === features.explain
  )
    draft.features.cmds = [];
  if (!OUTPUT_TYPES.includes(draft.output))
    invalid("output", "输出方式无效", OUTPUT_TYPES);
  const platforms = draft.features.platform;
  if (
    !Array.isArray(platforms) ||
    !platforms.length ||
    platforms.some((p) => !PLATFORM_TYPES.includes(p))
  )
    invalid("features.platform", "平台无效", PLATFORM_TYPES);
  if (typeof draft.features.mainPush !== "boolean")
    invalid("features.mainPush", "搜索面板推送必须是布尔值");
  if (errors.length) return { errors };
  try {
    return { command: finalizeCommand(draft, current?.features.code) };
  } catch (e) {
    return { errors: [{ path: "features/output", error: e.message }] };
  }
}

const getDbCommands = () => {
  return (
    utoolsFull.db
      .allDocs("qc_")
      .map((x) => x.data)
      // 打包进插件里的默认命令不落库，这条只是兜底
      .filter(
        (x) => x && x.features && !String(x.features.code).includes("default_")
      )
  );
};

const summarize = (command, activatedCodes) => ({
  code: command.features.code,
  explain: command.features.explain,
  cmds: command.features.cmds,
  platform: command.features.platform,
  program: command.program,
  output: command.output,
  tags: command.tags || [],
  enabled: activatedCodes.includes(command.features.code),
  ...(isWidgetCommand(command) ? { widget: command.widget } : {}),
});

const list = (params = {}) => {
  const activatedCodes = getActivatedCodes();
  const all = getDbCommands();
  let commands = all;
  if (params.tag)
    commands = commands.filter((x) => (x.tags || []).includes(params.tag));
  if (params.program)
    commands = commands.filter((x) => x.program === params.program);
  if (typeof params.enabled === "boolean") {
    commands = commands.filter(
      (x) => activatedCodes.includes(x.features.code) === params.enabled
    );
  }
  if (params.keyword) {
    const kw = String(params.keyword).toLowerCase();
    commands = commands.filter((x) => {
      const haystack = [
        x.features.code,
        x.features.explain,
        JSON.stringify(x.features.cmds),
        (x.tags || []).join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(kw);
    });
  }
  return {
    total: commands.length,
    tags: listTags(all),
    commands: commands.map((x) => summarize(x, activatedCodes)),
  };
};

const read = (code) => {
  if (!code) throw new Error("缺少 code 参数");
  if (isDefaultCommand(code)) {
    throw new Error(
      `${code} 是插件内置的默认命令，不落库也没有对应的数据，MCP 无法读取。内置命令一律只读，需要类似功能请用 qc_create_command 新建一条。`
    );
  }
  const doc = utoolsFull.db.get("qc_" + code);
  if (!doc?.data)
    throw new Error(`没有找到 ${code} 这条命令，先用 qc_list_commands 查一下`);
  return { command: doc.data, revision: doc._rev };
};

const get = (code) => read(code).command;

function create(command) {
  const result = prepare(command);
  if (result.errors) return result;
  return persist(result.command);
}

function update(code, command, expectedRevision) {
  const { command: current, revision: rev } = read(code);
  if (expectedRevision !== undefined && rev !== expectedRevision)
    throw Error("命令版本冲突，请重新 qc_get_command 后再修改");
  const result = prepare(command, current);
  if (result.errors) return result;
  return persist(result.command, rev, current);
}

const remove = (code) => {
  if (!code) throw new Error("缺少 code 参数");
  if (isDefaultCommand(code)) {
    throw new Error(`${code} 是插件内置的默认命令，不能删除。`);
  }
  const command = dbGet("qc_" + code);
  if (!command)
    throw new Error(`没有找到 ${code} 这条命令，先用 qc_list_commands 查一下`);
  dbRemove("qc_" + code);
  utoolsFull.removeFeature(code);
  removeWidgetState(code, utoolsFull);
  notifyUI();
  window.qcBridge?.removeHistory(code);
  // 历史记录一并清掉，等价于界面上的删除
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key.startsWith("editor_history_" + code + "_"))
      localStorage.removeItem(key);
  }
  return command;
};

const setEnabled = (codes, enabled) => {
  const changed = [];
  codes.forEach((code) => {
    if (isDefaultCommand(code)) return;
    const command = dbGet("qc_" + code);
    if (!command) return;
    utoolsFull.removeFeature(code);
    if (isWidgetCommand(command)) {
      setWidgetEnabled(code, enabled, utoolsFull);
    } else if (enabled) {
      utoolsFull.setFeature(window.lodashM.cloneDeep(command.features));
    }
    changed.push({ code, enabled });
  });
  return changed;
};

const listTags = (commands = getDbCommands()) => {
  const counts = Object.create(null);
  commands.forEach((x) => {
    const tags = x.tags && x.tags.length ? x.tags : ["未分类"];
    tags.forEach((t) => (counts[t] = (counts[t] || 0) + 1));
  });
  return Object.keys(counts).map((tag) => ({ tag, count: counts[tag] }));
};

// 落库 + 注册 feature，等价于界面保存
function persist(command, rev, current) {
  const code = command.features.code;
  const enabled = !current || getActivatedCodes().includes(code);
  const doc = { _id: "qc_" + code, data: command };
  if (current) doc._rev = rev;
  const result = utoolsFull.db.put(doc);
  if (!result?.ok) throw Error(result?.message || "保存失败，请检查版本冲突");
  if (isWidgetCommand(command)) {
    utoolsFull.removeFeature(code);
    setWidgetEnabled(code, enabled, utoolsFull);
  } else {
    if (current && isWidgetCommand(current)) {
      removeWidgetState(code, utoolsFull);
    }
    if (enabled) {
      utoolsFull.removeFeature(code);
      utoolsFull.setFeature(window.lodashM.cloneDeep(command.features));
    }
  }
  notifyUI();
  return { command, revision: result.rev || read(code).revision };
}

// 通知页面刷新列表，页面没打开时没人监听，忽略即可
const notifyUI = () => {
  try {
    window.dispatchEvent(new CustomEvent("qc:mcp-changed"));
  } catch (e) {
    console.log("notifyUI failed", e);
  }
};

module.exports = {
  prepare,
  read,
  list,
  get,
  create,
  update,
  remove,
  setEnabled,
  listTags,
  notifyUI,
};
