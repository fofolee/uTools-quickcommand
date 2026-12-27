const providers = {
  ark: {
    label: "生图模型 · 火山方舟",
    url: "https://ark.cn-beijing.volces.com/api/v3/images/generations",
    model: "doubao-seedream-5-5-261028",
  },
  dashscope: {
    label: "生图模型 · 阿里百炼",
    url: "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation",
    model: "qwen-image-2.0",
  },
  openai: {
    label: "生图模型 · OpenAI Images 兼容",
    url: "https://api.openai.com/v1/images/generations",
    model: "gpt-image-1",
  },
};

// 当前供应商沿用原有字段，其他供应商的地址、模型和密钥始终成组保存。
function imageSettings({ provider, auto, profiles = {}, url, model, token }) {
  return {
    provider,
    auto,
    profiles: { ...profiles },
    ...(provider && { url, model, token: token?.trim() || "" }),
  };
}

function switchImageProvider(current, provider) {
  const {
    provider: previous,
    auto,
    profiles,
    ...fields
  } = imageSettings(current);
  if (previous) profiles[previous] = fields;
  const saved = profiles[provider];
  delete profiles[provider];
  const { url, model, token = "" } = saved || providers[provider] || {};
  return { provider, auto, profiles, url, model, token };
}

function imageEndpoint({ provider, url, token }) {
  if (!Object.hasOwn(providers, provider) || !url?.trim())
    throw Error("请填写生图地址");
  if (!token?.trim()) throw Error("请单独填写生图 API Key");
  const target = new URL(url);
  if (
    target.protocol !== "https:" &&
    !(
      target.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)
    )
  )
    throw Error("请使用 HTTPS 或本机服务");
  if (target.username || target.password) throw Error("地址不能包含凭据");
  return target;
}

function resolveImageConfig({ provider, url, model, token }) {
  imageEndpoint({ provider, url, token });
  if (!model?.trim()) throw Error("请填写生图模型 ID");
  return {
    provider,
    url: url.trim(),
    model: model.trim(),
    token: token.trim(),
  };
}

function imageRequest({ provider, model }, prompt) {
  if (provider === "dashscope")
    return {
      model,
      input: { messages: [{ role: "user", content: [{ text: prompt }] }] },
      parameters: { size: "1024*1024", n: 1, watermark: false },
    };
  if (provider === "ark")
    return {
      model,
      prompt,
      size: "2048x2048",
      response_format: "b64_json",
      watermark: false,
      ...(/seedream-5-5/i.test(model)
        ? { background: "transparent", output_format: "png" }
        : {}),
    };
  return {
    model,
    prompt,
    n: 1,
    size: "1024x1024",
    ...(/^gpt-image-1/.test(model)
      ? { background: "transparent", output_format: "png" }
      : {}),
  };
}

async function requestImage(config, prompt, signal) {
  const response = await fetch(config.url, {
    method: "POST",
    redirect: "error",
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(config.token ? { Authorization: "Bearer " + config.token } : {}),
    },
    body: JSON.stringify(imageRequest(config, prompt)),
  });
  const data = await response.json().catch(() => ({}));
  const item = data.data?.[0];
  if (!response.ok || data.error || item?.error || data.code)
    throw Error(
      "生图请求失败（" + response.status + "），请检查接口、模型和余额"
    );
  if (item?.b64_json) return "data:image/png;base64," + item.b64_json;
  const url =
    item?.url ||
    data.output?.choices?.[0]?.message?.content?.find((c) => c.image)?.image;
  if (!/^https:\/\//i.test(url))
    throw Error("服务未返回可用图片，请检查生图协议");
  return url;
}
module.exports = {
  imageSettings,
  switchImageProvider,
  providers,
  imageEndpoint,
  resolveImageConfig,
  imageRequest,
  requestImage,
};
