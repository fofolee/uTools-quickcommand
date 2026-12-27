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

export function iconPrompt(name, style = "") {
  if (!name?.trim()) throw Error("请先填写命令名称");
  return `为软件命令「${name.trim()}」设计一枚原创彩色应用图标。参考 Icons8 Color 图标集，现代多彩的扁平矢量插画，具象生动、功能直观，有独特的品牌轮廓。协调鲜明的多色搭配，利用自然色块分割、重叠和同色系明暗变化体现层次，造型饱满，边角顺滑，保留恰当的内部细节。允许融合相关元素成为一个统一的图案。36px 下清晰，在深浅底都醒目。单张正方形画布，主体居中约占85%，真正透明背景。不要额外底板、黑色描边、单色线稿、复杂渐变、立体渲染、写实材质、投影、文字标签、水印。只输出一个独立图标。${style.trim()}`;
}

export async function generateIcon(
  name,
  {
    settings = readIconConfig(),
    configs = readConfigs(),
    chat = selectedChat(configs),
    style = "",
    progress = () => {},
  } = {}
) {
  const prompt = iconPrompt(name, style);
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
