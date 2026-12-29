// 带 # 的地址仅用于对话。无法从任意网关路径推导模型列表地址。
function buildApiUrl(baseUrl, endpoint) {
  const url = baseUrl.trim();
  if (url.endsWith("#")) {
    if (endpoint === "/models" || endpoint === "/api/tags")
      throw Error("使用完整对话地址时，请手动填写模型 ID");
    if (!url.slice(0, -1).trim()) throw Error("API 地址不能为空");
    return url.slice(0, -1);
  }
  const base = url.replace(/\/+$/, "");
  return base.endsWith(endpoint) ? base : base + endpoint;
}

// 编排只传引用或 {}。手写脚本和上游变量仍可传入完整配置。
function resolveChatConfig(config, readConfigs = () => []) {
  if (!config || !Object.keys(config).length) return readConfigs()[0] || {};
  if (Object.hasOwn(config, "configId")) {
    const configs = readConfigs();
    return (
      configs.find(
        (c) => c.id != null && String(c.id) === String(config.configId)
      ) ||
      configs[0] ||
      {}
    );
  }
  if (!config.apiType && config.modelType) {
    const apiUrl =
      config.modelType === "ollama"
        ? config.apiUrl?.replace(/\/api\/generate\/?$/, "")
        : config.apiUrl;
    return { ...config, apiType: config.modelType, apiUrl };
  }
  return config;
}

module.exports = { buildApiUrl, resolveChatConfig };
