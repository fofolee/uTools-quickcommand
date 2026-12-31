// uTools、开发服务和内置 AI 共用声明、处理器和本机权限。
const { prepareIcon, scheduleIcon, withIconStatus } = require("./icon");
const store = require("../command/store");
const { readRange } = require("../ai/readRange");
const interpreters = require("./interpreters");
const api = require("./api");
const schema = require("../command/schema");
const { tools } = require("../../plugin.json");
const { normalizePermissions } = require("../ai/agentPermissions");
const host = window.utools;
const labels = { read: "读取", write: "写入", run: "运行", delete: "删除" };
const TOOL_GROUPS = {
  public: ["qc_get_environment", "qc_api", "qc_script_guide", "read_canvas", "query_nodes", "edit_canvas"],
  read: ["qc_list_commands", "qc_get_command", "qc_get_versions"],
  write: ["qc_create_command", "qc_create_flow_command", "qc_update_command", "qc_restore_version"],
  run: ["qc_run_command", "run_canvas"],
  delete: ["qc_delete_command"],
};

function getPermissions() {
  try {
    const profile = host.db.get(`cfg_${host.getNativeId()}_profile`);
    return normalizePermissions(profile?.data?.mcpPermissions);
  } catch {
    return { read: false, write: false, run: "deny", delete: false };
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
  const html = window.qcBridge?.checkHtml?.(command);
  if (html?.errors.length) return checked({errors:html.errors});
  if (command.program === "html" && !html) {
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
    syntax: html?.syntax || (scripts.length
      ? "已检查 JS 语法（不含模块和外部脚本）"
      : "仅检查命令配置"),
  };
}

async function run(command, { input, timeout = 60000, renderHtml = false }, onStart) {
  if (typeof renderHtml !== "boolean") throw Error("renderHtml 必须是布尔值");
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 300000)
    throw Error("timeout 需为 1 到 300000 毫秒的整数");
  if (input !== undefined && typeof input !== "string")
    throw Error("input 必须是字符串");
  return bridge().runCommand(command, input, timeout, "mcp", renderHtml, onStart);
}

function update(params) {
  const { code, codes, enabled, command, revision, oldText, newText } = params;
  const partial =
    params.patch !== undefined ||
    oldText !== undefined ||
    newText !== undefined;
  if (enabled !== undefined || codes !== undefined) {
    if (partial || command !== undefined || revision !== undefined)
      throw Error("启停操作不能与修改内容或 revision 混用");
    if (
      (code === undefined) === (codes === undefined) ||
      typeof enabled !== "boolean"
    )
      throw Error("启停需提供 enabled 布尔值以及 code 或 codes 其中一项");
    const ids = codes === undefined ? [code] : codes;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.some((id) => typeof id !== "string" || !id.trim())
    )
      throw Error("需提供非空命令编号");
    const changed = store.setEnabled([...new Set(ids)], enabled);
    if (!changed.length) throw Error("没有匹配的自建命令");
    store.notifyUI();
    return { changed };
  }
  if (typeof code !== "string" || !code.trim()) throw Error("缺少 code");
  if (command === undefined) return patch(params);
  if (partial) throw Error("完整替换和局部更新不能混用");
  return save(command, code, revision);
}

function execute(params, permissions, onStart) {
  const { code, command, validateOnly = false } = params;
  if (typeof validateOnly !== "boolean")
    throw Error("validateOnly 必须是布尔值");
  if ((command === undefined) === (code === undefined))
    throw Error("请提供 code 或 command 其中一项");
  if (validateOnly && command === undefined)
    throw Error("仅校验需要提供 command 草稿");
  if (code !== undefined) return run(store.get(code), params);
  const result = validate(command);
  if (validateOnly || !result.ok) return result;
  return run(result.command, params, onStart);
}

function environment({ includeSchema }, permissions) {
  return {
    ...api.environment(),
    scriptEnvironment: interpreters.describe(host),
    permissions,
    uiReady: !!window.qcBridge,
    ...(includeSchema === true ? { schema } : {}),
  };
}

// 冷启动时 preload 已注册工具，Vue 的编排桥接可能仍在初始化。
async function canvasCall(name, params) {
  for (let i = 0; !window.qcBridge?.canvas && i < 100; i++)
    await new Promise((resolve) => setTimeout(resolve, 50));
  if (!window.qcBridge?.canvas) throw Error("画布工具尚未加载，请稍后重试");
  return window.qcBridge.canvas(name, params);
}

const handlers = {
  async qc_get_environment(params, permissions) {
    const info = environment(params, permissions);
    if (params.probe !== undefined) {
      const result = await run(interpreters.versionCommand(params.probe), {timeout:10000});
      const version = (Array.isArray(result.output) ? result.output.join("") : String(result.output || "")).trim().match(/(?:^|\n)(\d+\.\d+\.\d+)$/)?.[1];
      info.probe = {program:params.probe, version:result.ok && version || null};
      if (!info.probe.version) info.probe.error = "解释器未返回有效版本，请检查环境配置";
    }
    return info;
  },
  qc_script_guide: (params, permissions) => ({
    ...(params.includeSchema === true ? environment(params, permissions) : {}),
    scriptGuide: api.scriptGuide(params),
  }),
  read_canvas: (params) => canvasCall("read_canvas", params),
  query_nodes: (params) => canvasCall("query_nodes", params),
  run_canvas: (params) => canvasCall("run_canvas", params),
  edit_canvas: (params) => canvasCall("edit_canvas", params),
  qc_create_flow_command: (params) => canvasCall("qc_create_flow_command", params),
  qc_api: api.lookup,
  qc_run_command: execute,
  qc_list_commands: store.list,
  qc_get_command: ({ code, range }) => {
    const result = withIconStatus(store.read(code));
    if (range && typeof result.command.cmd === "string") {
      const {code:part, ...info} = readRange(result.command.cmd, range);
      return {...result, range:info, command:{...result.command, cmd:part}};
    }
    return result;
  },
  qc_create_command: ({ command }) => save(command),
  qc_update_command: update,
  qc_get_versions: ({ code, versionId }) => {
    if (versionId !== undefined) return version(code, versionId);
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
  qc_restore_version: ({ code, versionId, revision }) =>
    patch({ code, patch: version(code, versionId), revision }),
  qc_delete_command: ({ code }) => ({ command: store.remove(code) }),
};

const groupOf = (name) =>
  Object.keys(TOOL_GROUPS).find((group) => TOOL_GROUPS[group].includes(name));
const withPermissionCheck =
  (name, internal = false, approve, onStart) =>
  async (params = {}) => {
    const probing = name === "qc_get_environment" && params?.probe !== undefined;
    const group = probing ? "run" :
      (name === "qc_run_command" || name === "run_canvas") && params?.validateOnly === true
        ? "public"
        : groupOf(name);
    if (!group) return { ok: false, error: "未知工具" };
    const { run: runMode, ...other } = getPermissions();
    const permissions = {
      ...other,
      runMode,
      run: runMode === "allow" || (internal && runMode === "ask"),
    };
    if (group !== "public" && permissions[group] !== true)
      return {
        ok: false,
        error: group === "run" && runMode === "ask"
          ? "运行权限为「每次询问」，外部 MCP 无法请求确认，已禁止执行"
          : `AI 配置中未开启「${labels[group]}」权限`,
      };
    try {
      // 确认回调只由内置助手传入，MCP 请求参数不能标记为已授权。
      if (group === "run" && runMode === "ask") {
        if ((await approve?.(probing ? {command: interpreters.versionCommand(params.probe)} : params)) !== true || getPermissions().run === "deny")
          return { ok: false, error: "未获准执行，请停止运行并说明未验证的部分" };
      }
      const creating = name === "qc_create_command";
      const saving = creating || name === "qc_update_command";
      if (saving) params = await prepareIcon(params, creating);
      const result = await handlers[name](params, permissions, onStart);
      // 内置助手的系统消息已包含面向 run_snippet 的版本。
      if (!internal && name === "qc_script_guide")
        result.scriptGuide.usage.push(require("../ai/workflowGuide").workflowGuide({ external: true }));
      if (saving && result.command)
        scheduleIcon(params, result, creating, store, () => getPermissions().write === true);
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
if (host.isDev?.()) require("../../../tests/dev-mcp.cjs")(withPermissionCheck);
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
    call: (name, args, approve, onStart) =>
      withPermissionCheck(name, true, approve, onStart)(args),
  },
};
