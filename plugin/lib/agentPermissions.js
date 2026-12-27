// 旧版只有运行开关。未设置时默认由内置助手询问，未知值按禁止处理。
function normalizePermissions(settings) {
  const { run = "ask", ...rest } = settings || {};
  const mode =
    run === true || run === "allow" ? "allow" : run === "ask" ? "ask" : "deny";
  return { read: true, write: true, delete: false, ...rest, run: mode };
}

module.exports = { normalizePermissions };
