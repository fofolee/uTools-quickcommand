const { imageEndpoint } = require("./providers");

// 只看输出模态。支持图片输入的视觉模型不一定能生图。
function isImageModel(model, id) {
  const outputs =
    model.modalities?.output_modalities ??
    model.output_modalities ??
    model.architecture?.output_modalities ??
    model.response_modality;
  if (Array.isArray(outputs) && outputs.length)
    return outputs.some((type) => /^image$/i.test(type));
  const capabilities = model.capabilities;
  if (typeof capabilities?.image_generation === "boolean")
    return capabilities.image_generation;
  if (
    Array.isArray(capabilities) &&
    capabilities.some((c) => /^(IG|image_generation|text.to.image)$/i.test(c))
  )
    return true;
  return (
    !/edit|inpaint|upscale|embedding|vision|image.to.video/i.test(id) &&
    /(?:^|[/:_-])(?:seedream|gpt-image|dall-e|qwen-image|wanx(?:\d+(?:\.\d+)?)?-t2i|wan\d+(?:\.\d+)?-(?:t2i|image)|flux|stable-diffusion|imagen|text-to-image)(?:$|[._:-])/i.test(
      id
    )
  );
}

function modelsUrl(config) {
  const url = imageEndpoint(config);
  url.search = "";
  url.hash = "";
  if (
    config.provider === "dashscope" &&
    url.hostname.endsWith(".maas.aliyuncs.com")
  ) {
    url.pathname = "/api/v1/models";
    url.search = "?capabilities=IG&page_size=100";
  } else if (config.provider === "dashscope") {
    url.pathname = "/compatible-mode/v1/models";
  } else {
    if (!/\/images\/generations\/?$/.test(url.pathname))
      throw Error("无法推断模型列表地址，请手动填写模型 ID");
    url.pathname = url.pathname.replace(/\/images\/generations\/?$/, "/models");
  }
  return url.href;
}

async function listImageModels(config) {
  const url = modelsUrl(config);
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + config.token.trim() },
  }).catch(() => {
    throw Error("获取失败，请检查接口或手动填写模型 ID");
  });
  if (!response.ok)
    throw Error("无法获取列表（" + response.status + "），可手动填写模型 ID");
  const data = await response.json();
  const rows = data.data ?? data.output?.models ?? data.models;
  const ids = new Set();
  if (Array.isArray(rows))
    for (const row of rows) {
      const id = typeof row === "string" ? row : row?.id || row?.model;
      if (typeof id === "string" && isImageModel(row, id)) ids.add(id);
    }
  if (!ids.size) throw Error("未识别到生图模型，可使用预设或手动填写模型 ID");
  return [...ids].map((id) => ({ id, label: id }));
}
module.exports = { listImageModels };
