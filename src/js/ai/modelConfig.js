import { getUniqueId } from "js/common/uuid";
import { dbManager } from "js/utools";

export const providers = [
  {
    value: "utools",
    label: "uTools AI",
    icon: "img:logo/utools.png",
    note: "使用 uTools 账户余额，无需密钥",
  },
  {
    value: "openai",
    label: "自定义 API",
    icon: "link",
    note: "使用自己的 OpenAI 兼容服务",
  },
  { value: "ollama", label: "Ollama", icon: "computer", note: "连接本地模型" },
];

export function createConfig(apiType) {
  return {
    id: getUniqueId(),
    apiType,
    apiUrl: apiType === "ollama" ? "http://localhost:11434" : "",
    apiToken: "",
    name: "",
    model: "",
  };
}

export async function listModels(config) {
  if (config.apiType === "utools")
    return (await window.utools.allAiModels()).map(({ id, label, vision }) => ({
      vision,
      id,
      label: label || id,
    }));
  const { success, result, error } = await window.getModelsFromAiApi(config);
  if (!success) throw Error(error);
  return result.map((id) => ({ id, label: id }));
}

export const readConfigs = () => dbManager.getStorage("cfg_aiConfigs") || [];
export function saveConfigs(configs) {
  dbManager.setStorage("cfg_aiConfigs", window.lodashM.cloneDeep(configs));
  window.dispatchEvent(new Event("qc-models-changed"));
}

export const providerOf = (type) => providers.find((p) => p.value === type);
export const supportsUTools = typeof window.utools.allAiModels === "function";
export const matchModel = (configs, config) =>
  configs.find(
    (c) =>
      c.apiType === config.apiType &&
      c.model === config.model &&
      (c.apiType === "utools" ||
        (c.apiUrl === config.apiUrl && c.apiToken === config.apiToken))
  );
