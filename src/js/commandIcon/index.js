import { iconPrompt } from "./design";
import { dbManager } from "js/utools";
import { readConfigs } from "js/ai/modelConfig";
import { providers, requestImage, resolveImageConfig } from "./providers";
import { drawSvg } from "./svg";
import { normalizeIcon } from "./normalize";

const key = "cfg_commandIcon";
export function readIconConfig() {
  return { provider: "", auto: true, ...dbManager.getStorage(key) };
}
export function saveIconConfig(config) {
  const { provider, auto, url, model, token } = config;
  dbManager.setStorage(
    key,
    provider
      ? { provider, auto, url, model, token: token.trim() }
      : { provider: "", auto }
  );
}
export function selectedChat(configs = readConfigs()) {
  return (
    configs.find(
      (c) => String(c.id) === localStorage.getItem("qc.lastModel")
    ) || configs[0]
  );
}

export async function generateIcon(
  name,
  {
    settings = readIconConfig(),
    configs = readConfigs(),
    chat = selectedChat(configs),
    style = "",
    design,
    progress = () => {},
  } = {}
) {
  const prompt = iconPrompt(name, style, design);
  if (!settings.provider) {
    if (!chat?.model) throw Error("请先在 AI 设置中添加模型");
    return drawSvg(chat, prompt, progress);
  }
  const config = resolveImageConfig(settings);
  progress("正在生成 · " + providers[config.provider].label);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  try {
    const image = await requestImage(config, prompt, controller.signal);
    return { icon: await normalizeIcon(image) };
  } finally {
    clearTimeout(timer);
  }
}

export const iconBridge = {
  normalize: normalizeIcon,
  available() {
    return !!(readIconConfig().provider || selectedChat()?.model);
  },
  auto() {
    return readIconConfig().auto && this.available();
  },
  async generate(name, style) {
    return (await generateIcon(name, { style })).icon;
  },
};
