const { getDefaultCommand } = require("../command/rules");
const jobs = new Map();
// 旧客户端的 ai 请求也只查 Icons8，不再调用生图模型。
const isLookup = (type) => type === "icons8" || type === "ai";

function withIconStatus(result) {
  const job = jobs.get(result.command.features.code);
  if (job && job.revision === result.revision) result.iconStatus = job.status;
  return result;
}

// 外部提供的图标优先。已有插件资源保持相对路径，其余必须在写入前转成 PNG。
async function prepareIcon(params, creating) {
  const { command, patch } = params;
  const icon =
    creating && command?.features?.icon && isLookup(params.icon?.type)
      ? undefined
      : params.icon;
  if (!creating && params.enabled !== undefined) {
    if (icon) throw Error("启停操作不能同时设置图标");
    return params;
  }
  const input = command || patch;
  if (input?.icon !== undefined)
    throw Error("请将 icon 放在 command 或 patch 外层，或使用 features.icon");
  let source = icon ?? input?.features?.icon;
  if (!source) return params;
  if (typeof source === "object" && source !== icon)
    throw Error("features.icon 仅支持字符串，请使用外层 icon 参数");
  if (
    typeof source === "string" &&
    /^logo\/[\w.-]+\.(png|svg|ico)$/i.test(source) &&
    !icon
  )
    return params;
  const service = window.qcBridge?.icons;
  const withIcon = (value) => ({
    ...params,
    [creating || command ? "command" : "patch"]: {
      ...input,
      features: { ...input?.features, icon: value },
    },
  });
  if (typeof source === "object") {
    const { type, value } = source;
    if (type === "default" || isLookup(type)) {
      if (!creating && isLookup(type) && !service)
        throw Error("请先打开快捷命令以加载图标服务");
      return withIcon(undefined);
    }
    if (
      !["file", "url", "base64", "svg"].includes(type) ||
      typeof value !== "string" ||
      !value.trim()
    )
      throw Error("图标需提供 type 和 value");
    if (type === "file" && !/^(?:\/|[a-z]:[\\/]|\\\\)/i.test(value))
      throw Error("请提供本地图片的绝对路径");
    if (type === "url" && !/^https?:\/\//i.test(value))
      throw Error("图片地址无效");
    if (type === "svg" && !value.trim().startsWith("<"))
      throw Error("请提供 SVG 源码");
    if (
      type === "base64" &&
      !/^data:image\//i.test(value) &&
      !/^[a-z0-9+/=\s]+$/i.test(value)
    )
      throw Error("请提供 Base64 图片");
    source =
      type === "base64" && !value.startsWith("data:")
        ? "data:image/png;base64," + value
        : value;
  }
  if (typeof source !== "string") throw Error("图标格式无效");
  if (!service) throw Error("请先打开快捷命令以加载图标服务");
  return withIcon(await service.normalize(source));
}

function scheduleIcon(params, result, creating, store, canWrite) {
  if (!result.ok) return;
  const service = window.qcBridge?.icons;
  const { command, code, revision } = result;
  const { features, program } = command;
  const type = params.icon?.type;
  if (creating) {
    if (
      (params.icon && !isLookup(type)) ||
      features.icon !== getDefaultCommand(program).features.icon ||
      !service?.auto()
    )
      return;
  } else if (!isLookup(type)) return;
  const job = { revision, status: "generating" };
  jobs.set(code, job);
  result.iconStatus = job.status;
  // 先返回创建结果。等待期间若用户又编辑、删除或撤销写权限，则不写回。
  service
    .generate(features.explain, params.icon?.keywords)
    .then((icon) => {
      if (jobs.get(code) !== job) return;
      if (!canWrite() || store.read(code).revision !== revision) {
        jobs.delete(code);
        return;
      }
      const saved = store.update(
        code,
        { ...command, features: { ...features, icon } },
        revision
      );
      if (saved.errors) throw Error("图标保存失败");
      jobs.delete(code);
    })
    .catch((error) => {
      console.warn("图标未更新", error.message);
      job.status = "failed";
      setTimeout(() => {
        if (jobs.get(code) === job) jobs.delete(code);
      }, 300000);
    });
}

module.exports = { prepareIcon, scheduleIcon, withIconStatus };
