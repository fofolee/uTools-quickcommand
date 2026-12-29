const AI_API_URL_VERSION_KEY = "cfg_aiApiUrlVersion";
const AI_CONFIGS_KEY = "cfg_aiConfigs";
const CURRENT_AI_API_URL_VERSION = 2;

function migrateOpenAIBaseUrl(apiUrl) {
  const url = String(apiUrl || "").trim().replace(/\/+$/, "");
  if (!url || url.endsWith("#")) return url;
  if (/\/v1\/(?:chat\/completions|models)$/i.test(url)) {
    return url.replace(/\/(?:chat\/completions|models)$/i, "");
  }
  if (/\/v1$/i.test(url)) return url;
  return `${url}/v1`;
}

function migrateStoredAIConfigs(storage) {
  const version = Number(storage.getStorage(AI_API_URL_VERSION_KEY) || 0);
  if (version >= CURRENT_AI_API_URL_VERSION) return false;

  const configs = storage.getStorage(AI_CONFIGS_KEY) || [];
  let changed = false;
  const migratedConfigs = configs.map((config) => {
    if (config.apiType !== "openai" || !config.apiUrl) return config;
    const apiUrl = migrateOpenAIBaseUrl(config.apiUrl);
    if (apiUrl === config.apiUrl) return config;
    changed = true;
    return { ...config, apiUrl };
  });

  if (changed) storage.setStorage(AI_CONFIGS_KEY, migratedConfigs);
  storage.setStorage(AI_API_URL_VERSION_KEY, CURRENT_AI_API_URL_VERSION);
  return changed;
}

module.exports = {
  AI_API_URL_VERSION_KEY,
  CURRENT_AI_API_URL_VERSION,
  migrateOpenAIBaseUrl,
  migrateStoredAIConfigs,
};
