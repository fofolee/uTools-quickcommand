// uTools、开发服务和内置 AI 共用声明、处理器和本机权限。
const store = require("./commandStore");
const api = require("./mcpApi");
const schema = require("./commandSchema");
const { tools } = require("../plugin.json");
const defaults = require("./mcpDefaults.json");
const host = window.utools;
const labels = { read: "读取", write: "写入", run: "运行", delete: "删除" };
const TOOL_GROUPS = {
  public: [
    "qc_get_schema",
    "qc_get_environment",
    "qc_search_api",
    "qc_get_api",
    "qc_validate_command",
  ],
  read: [
    "qc_list_commands",
    "qc_get_command",
    "qc_list_tags",
    "qc_list_versions",
    "qc_get_version",
  ],
  write: [
    "qc_create_command",
    "qc_update_command",
    "qc_set_enabled",
    "qc_patch_command",
    "qc_restore_version",
  ],
  run: ["qc_run_command", "qc_preview_command"],
  delete: ["qc_delete_command"],
};

function getPermissions() {
  try {
    const profile = host.db.get(`cfg_${host.getNativeId()}_profile`);
    return { ...defaults, ...profile?.data?.mcpPermissions };
  } catch {
    return { read: false, write: false, run: false, delete: false };
  }
}

function bridge() {
  if (!window.qcBridge)
    throw Error("请打开一次快捷命令插件，加载命令运行器和版本管理");
  return window.qcBridge;
}

function checked(result) {
  return result.errors
    ? { ok: false, error: "请按 errors 修正命令", errors: result.errors }
    : { ok: true, ...result };
}

function version(code, versionId) {
  store.get(code);
  const history = bridge().history;
  const entry = history.listVersions(code).find((v) => v.id === versionId);
  if (!entry) throw Error("找不到指定版本");
  return {
    program: entry.program,
    cmd: history.getVersionContent(code, versionId),
  };
}

function save(command, code, revision) {
  const previous = code ? store.read(code) : null;
  const result = checked(
    previous
      ? store.update(code, command, revision ?? previous.revision)
      : store.create(command)
  );
  if (!result.ok) return result;
  result.code = result.command.features.code;
  // 复用编辑器的脚本历史。历史写入失败时不要让客户端重试已成功的创建。
  try {
    for (const item of [previous?.command, result.command]) {
      if (item && item.program !== "quickcomposer")
        bridge().history.appendVersion(result.code, {
          content: item.cmd,
          program: item.program,
          source: "mcp",
          label: "MCP",
        });
    }
  } catch (e) {
    result.warning = "命令已保存，历史记录未写入：" + e.message;
  }
  return result;
}

function patch({ code, patch = {}, oldText, newText, revision }) {
  const { command: current, revision: baseRevision } = store.read(code);
  if (!patch || typeof patch !== "object" || Array.isArray(patch))
    throw Error("patch 必须是对象");
  const command = {
    ...current,
    ...patch,
    features: { ...current.features, ...patch.features },
  };
  if (oldText !== undefined || newText !== undefined) {
    if (
      typeof current.cmd !== "string" ||
      typeof oldText !== "string" ||
      !oldText ||
      typeof newText !== "string" ||
      patch.cmd !== undefined
    )
      throw Error("请提供非空 oldText 和 newText，不能同时替换 cmd");
    const pos = current.cmd.indexOf(oldText);
    if (pos < 0 || pos !== current.cmd.lastIndexOf(oldText))
      throw Error("原文不存在或不唯一，请重新读取并扩大匹配范围");
    command.cmd = current.cmd.replace(oldText, () => newText);
  } else if (!Object.keys(patch).length) throw Error("缺少修改内容");
  return save(command, code, revision ?? baseRevision);
}

function validate(command) {
  const result = checked(store.prepare(command));
  if (!result.ok) return result;
  delete result.command.features.code;
  const scripts = [];
  if (["quickcommand", "javascript"].includes(command.program))
    scripts.push(command.cmd);
  if (command.program === "html") {
    const doc = new DOMParser().parseFromString(command.cmd, "text/html");
    for (const script of doc.scripts)
      if (
        !script.src &&
        (!script.type || /^(text|application)\/javascript$/.test(script.type))
      )
        scripts.push(script.textContent);
  }
  try {
    // 仅解析，不运行脚本。新建草稿时也允许保存未完成的代码。
    for (const script of scripts) new Function(script);
  } catch (e) {
    return checked({ errors: [{ path: "cmd", error: e.message }] });
  }
  return {
    ...result,
    syntax: scripts.length
      ? "已检查 JS 语法（不含模块和外部脚本）"
      : "仅检查命令配置",
  };
}

async function run(command, { input, timeout = 10000 }) {
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 300000)
    throw Error("timeout 需为 1 到 300000 毫秒的整数");
  if (input !== undefined && typeof input !== "string")
    throw Error("input 必须是字符串");
  return bridge().runCommand(command, input, timeout);
}

const handlers = {
  qc_get_schema: () => ({ schema: schema + "\n" + api.guide }),
  qc_get_environment: () => ({
    ...api.environment(),
    permissions: getPermissions(),
    uiReady: !!window.qcBridge,
  }),
  qc_search_api: api.search,
  qc_get_api: api.get,
  qc_validate_command: ({ command }) => validate(command),
  qc_preview_command: (params) => {
    const result = validate(params.command);
    return result.ok ? run(result.command, params) : result;
  },
  qc_run_command: (params) => run(store.get(params.code), params),
  qc_list_commands: store.list,
  qc_list_tags: () => ({ tags: store.listTags() }),
  qc_get_command: ({ code }) => store.read(code),
  qc_create_command: ({ command }) => save(command),
  qc_update_command: ({ command, code, revision }) => {
    if (!code) throw Error("缺少 code");
    return save(command, code, revision);
  },
  qc_patch_command: patch,
  qc_list_versions: ({ code }) => {
    store.get(code);
    return {
      versions: bridge()
        .history.listVersions(code)
        .map(({ id, timestamp, program, source, label, stats }) => ({
          id,
          timestamp,
          program,
          source,
          label,
          stats,
        })),
    };
  },
  qc_get_version: ({ code, versionId }) => version(code, versionId),
  qc_restore_version: ({ code, versionId, revision }) =>
    patch({ code, patch: version(code, versionId), revision }),
  qc_delete_command: ({ code }) => ({ command: store.remove(code) }),
  qc_set_enabled: ({ codes, enabled }) => {
    if (!Array.isArray(codes) || !codes.length || typeof enabled !== "boolean")
      throw Error("请提供非空 codes 和布尔值 enabled");
    const changed = store.setEnabled(codes, enabled);
    if (!changed.length) throw Error("没有匹配的自建命令");
    store.notifyUI();
    return { changed };
  },
};

const groupOf = (name) =>
  Object.keys(TOOL_GROUPS).find((group) => TOOL_GROUPS[group].includes(name));
const withPermissionCheck =
  (name) =>
  async (params = {}) => {
    const group = groupOf(name);
    if (!group) return { ok: false, error: "未知工具" };
    const permissions = getPermissions();
    if (group !== "public" && permissions[group] !== true)
      return { ok: false, error: `AI 配置中未开启「${labels[group]}」权限` };
    try {
      const result = await handlers[name](params);
      if (!permissions.read && group !== "public") delete result.command;
      return { ok: true, ...result };
    } catch (e) {
      return { ok: false, error: String(e?.message || e) };
    }
  };

function applyPermissions() {
  if (typeof host.registerTool === "function") {
    for (const name of Object.keys(tools))
      host.registerTool(name, withPermissionCheck(name));
  }
  return getPermissions();
}
applyPermissions();
if (host.isDev?.()) require("../../test/dev-mcp.cjs")(withPermissionCheck);
module.exports = {
  applyPermissions,
  getPermissions,
  TOOL_GROUPS,
  internal: {
    tools: Object.entries(tools).map(
      ([name, { description, inputSchema }]) => ({
        type: "function",
        function: { name, description, parameters: inputSchema },
      })
    ),
    call: (name, args) => withPermissionCheck(name)(args),
  },
};
