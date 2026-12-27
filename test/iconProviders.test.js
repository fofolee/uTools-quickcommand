const assert = require("node:assert/strict");
const {
  providers,
  imageSettings,
  switchImageProvider,
  resolveImageConfig,
  requestImage,
} = require("../src/js/commandIcon/providers");

const { listImageModels } = require("../src/js/commandIcon/modelList");

const {
  designCombinations,
  iconPrompt,
} = require("../src/js/commandIcon/design");
const { generateCandidates } = require("../src/js/commandIcon/batch");

module.exports = async function testImageProviders() {
  const [defaultDesign] = designCombinations();
  assert.deepEqual(defaultDesign, { theme: "Fluent", composition: "单主体" });
  assert.equal(iconPrompt("测试"), iconPrompt("测试", "", defaultDesign));
  const plans = designCombinations({
    theme: ["Fluent", "Material"],
    composition: ["单主体", "双元素"],
  });
  assert.equal(plans.length, 4);
  const batch = await generateCandidates(
    plans,
    async (design) => {
      if (design === plans[0]) throw Error("模拟单张失败");
      return { icon: iconPrompt("测试", "橙色", design) };
    },
    { active: () => true, onReady() {}, progress() {} }
  );
  assert.equal(batch.icons.length, 3);
  assert.match(batch.note, /模拟单张失败/);
  for (const { icon, theme, composition } of batch.icons) {
    assert.ok(icon.includes(theme) && icon.includes("橙色"));
    assert.ok(
      icon.includes(composition === "单主体" ? "一个完整" : "辅助意象")
    );
  }

  // 旧版单供应商配置 → SVG → 另一供应商 → 保存重开 → 原供应商。
  const originalImage = {
    provider: "ark",
    auto: false,
    url: "https://example.org/images/generations",
    model: "custom",
    token: "ark-key",
  };
  const svg = switchImageProvider(originalImage, "");
  const saved = JSON.parse(JSON.stringify(imageSettings(svg)));
  assert.equal(saved.token, undefined);
  const other = switchImageProvider(saved, "openai");
  assert.equal(other.token, "");
  other.token = "openai-key";
  const restored = switchImageProvider(imageSettings(other), "ark");
  assert.deepEqual(
    resolveImageConfig(restored),
    resolveImageConfig(originalImage)
  );
  assert.equal(restored.auto, false);
  assert.equal(switchImageProvider(restored, "openai").token, "openai-key");
  assert.equal(originalImage.profiles, undefined);
  const cleared = switchImageProvider({ ...restored, token: "" }, "");
  assert.equal(switchImageProvider(cleared, "ark").token, "");

  const ark = { ...providers.ark, provider: "ark", sourceId: "chat" };
  assert.throws(
    () => resolveImageConfig(ark, [{ id: "chat", apiToken: "test" }]),
    /单独填写/
  );
  assert.equal(resolveImageConfig({ ...ark, token: " own " }).token, "own");
  const original = global.fetch;
  try {
    for (const [provider, config] of Object.entries(providers)) {
      global.fetch = async (url, options) => {
        assert.equal(
          url,
          {
            ark: "https://ark.cn-beijing.volces.com/api/v3/models",
            openai: "https://api.openai.com/v1/models",
            dashscope:
              "https://dashscope.aliyuncs.com/compatible-mode/v1/models",
          }[provider]
        );
        assert.equal(options.headers.Authorization, "Bearer own");
        assert.equal(options.redirect, "error");
        return {
          ok: true,
          json: async () => ({
            data: [
              { id: config.model },
              { id: config.model },
              { id: "qwen-image-edit" },
              {
                id: "vision",
                modalities: {
                  input_modalities: ["image"],
                  output_modalities: ["text"],
                },
              },
              { id: "custom", modalities: { output_modalities: ["image"] } },
              { id: "gpt-image-test", output_modalities: ["text"] },
              { id: "deepseek-v4" },
            ],
          }),
        };
      };
      const options = { ...config, provider, token: "own" };
      assert.deepEqual(
        (await listImageModels(options)).map((m) => m.id),
        [config.model, "custom"]
      );
      await listImageModels({ ...options, model: "" });
      global.fetch = async (url, options) => {
        assert.equal(url, config.url);
        const body = JSON.parse(options.body);
        assert.equal(body.model, config.model);
        assert(!body.image && !body.images);
        if (provider === "dashscope") {
          assert.deepEqual(body.input.messages[0].content, [{ text: "Color" }]);
          return {
            ok: true,
            json: async () => ({
              output: {
                choices: [
                  {
                    message: {
                      content: [{ image: "https://example.org/icon.png" }],
                    },
                  },
                ],
              },
            }),
          };
        }
        assert.equal(body.prompt, "Color");
        return {
          ok: true,
          json: async () => ({ data: [{ b64_json: "AAAA" }] }),
        };
      };
      const result = await requestImage(
        { ...config, provider, token: "test" },
        "Color"
      );
      assert.equal(
        result,
        provider === "dashscope"
          ? "https://example.org/icon.png"
          : "data:image/png;base64,AAAA"
      );
    }
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        output: { models: [{ model: "new-model", capabilities: ["IG"] }] },
      }),
    });
    assert.equal(
      (await listImageModels({ ...ark, token: "own" }))[0].id,
      "new-model"
    );
    global.fetch = async () => ({
      ok: true,
      json: async () => ({ data: [{ id: "text" }] }),
    });
    await assert.rejects(listImageModels({ ...ark, token: "own" }), /手动填写/);
  } finally {
    global.fetch = original;
  }
  console.log("生图协议、纯文本请求与独立密钥和生图模型识别通过");
};
