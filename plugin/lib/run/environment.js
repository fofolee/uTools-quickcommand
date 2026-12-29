// 与命令编辑器共用覆盖规则。Alias 是用户的 shell 前置脚本，查询环境时不可执行或回传。
function scriptEnvironment(profile = {}) {
  return {
    envPath: profile?.envPath?.trim() || "",
    alias: profile?.alias?.trim() || "",
  };
}

function localEnvironment(host) {
  try {
    return scriptEnvironment(
      host.db.get("cfg_" + host.getNativeId() + "_profile")?.data
    );
  } catch {
    return scriptEnvironment();
  }
}

module.exports = { scriptEnvironment, localEnvironment };
