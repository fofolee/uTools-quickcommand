import { normalizeIcon } from "./normalize";

// 视觉复核只提交刚生成的图，不截取插件界面。
async function preview(icon) {
  const img = new Image();
  img.src = icon;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 160, 160);
  ctx.fillStyle = "#202631";
  ctx.fillRect(160, 0, 160, 160);
  ctx.drawImage(img, 0, 0, 160, 160);
  ctx.drawImage(img, 222, 62, 36, 36);
  return canvas.toDataURL();
}

async function ask(config, prompt) {
  let controller, timer;
  try {
    const res = await Promise.race([
      window.quickcommand.askAI({ prompt }, config, {
        showProcessBar: false,
        iconTask: true,
        onFetch: (c) => (controller = c),
      }),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(Error("图标生成超时"));
          controller?.abort?.();
        }, 90000);
      }),
    ]);
    if (!res.success) throw Error(res.error || "对话模型未能生成图标，请检查 AI 配置");
    return res.result.split("</think>").pop().trim();
  } finally {
    clearTimeout(timer);
  }
}

function extract(text) {
  const svg = text.match(/<svg\b[\s\S]*?<\/svg>/gi)?.pop();
  if (!svg) throw Error("模型未返回 SVG，请重新生成");
  return svg;
}

export async function drawSvg(config, prompt, progress) {
  const format =
    "仅输出一个独立 SVG 源码，xmlns 正确，画布 128×128，使用基础几何和路径，直接标注填色，渐变节点必须用 stop-color 属性，禁止 style 属性。不要外链、脚本、样式表、滤镜或动画。";
  progress("1/3 · 构思图形");
  const plan = await ask(
    config,
    prompt +
      "现在仅设计，给出视觉隐喻、构图、配色、图层和几何坐标。画布128×128，限300字。"
  );
  progress("2/3 · 绘制 SVG");
  const svg = extract(await ask(config, prompt + format + "设计方案：" + plan));
  const draft = await normalizeIcon(svg);
  progress("3/3 · 检查小尺寸效果");
  try {
    const text =
      prompt +
      "查看左侧放大图和右侧36px图。检查剪影、重心、留白、深浅底对比度与细节粘连，保留辨识点，修正缺陷。" +
      format +
      svg;
    const image = await preview(draft);
    const content =
      config.apiType === "ollama"
        ? text
        : [
            { type: "text", text },
            { type: "image_url", image_url: { url: image } },
          ];
    const reviewed = await normalizeIcon(extract(await ask(config, content)));
    return { icon: reviewed };
  } catch {
    return { icon: draft };
  }
}
