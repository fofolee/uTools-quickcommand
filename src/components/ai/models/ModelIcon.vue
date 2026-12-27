<template>
  <img v-if="logo" :src="logo[1]" :class="{ mono: logo[2] }" alt="" />
  <q-icon v-else size="17px" :name="providerOf(config.apiType)?.icon || 'layers'" />
</template>
<script>
import { providerOf } from "js/ai/modelConfig";
import deepseek from "@lobehub/icons-static-svg/icons/deepseek-color.svg";
import qwen from "@lobehub/icons-static-svg/icons/qwen-color.svg";
import openai from "@lobehub/icons-static-svg/icons/openai.svg";
import gemini from "@lobehub/icons-static-svg/icons/gemini-color.svg";
import claude from "@lobehub/icons-static-svg/icons/claude-color.svg";
import doubao from "@lobehub/icons-static-svg/icons/doubao-color.svg";
import kimi from "@lobehub/icons-static-svg/icons/kimi-color.svg";
import glm from "@lobehub/icons-static-svg/icons/zhipu-color.svg";
import grok from "@lobehub/icons-static-svg/icons/grok.svg";
import llama from "@lobehub/icons-static-svg/icons/meta-color.svg";
import mistral from "@lobehub/icons-static-svg/icons/mistral-color.svg";
import minimax from "@lobehub/icons-static-svg/icons/minimax-color.svg";
import wenxin from "@lobehub/icons-static-svg/icons/wenxin-color.svg";
import hunyuan from "@lobehub/icons-static-svg/icons/hunyuan-color.svg";
import flux from "@lobehub/icons-static-svg/icons/flux.svg";

// 只打包使用的图标。优先识别模型 ID，其次识别服务返回的名称或用户别名。
const families = [
  [/deep[-_ ]?seek|深度求索/i, deepseek],
  [/qwen|千问|万相|\bwan[.\d-]/i, qwen],
  [/claude|anthropic/i, claude],
  [/gemini|gemma|imagen|nano[- ]?banana/i, gemini],
  [/gpt|openai|dall-e|\bo[134]\b/i, openai, true],
  [/moonshot|kimi|月之暗面/i, kimi],
  [/glm|智谱|cogview/i, glm],
  [/grok/i, grok, true],
  [/llama/i, llama],
  [/mistral|mixtral|codestral/i, mistral],
  [/minimax|海螺/i, minimax],
  [/ernie|文心/i, wenxin],
  [/hunyuan|混元/i, hunyuan],
  [/flux/i, flux, true],
  [/doubao|seedream|豆包/i, doubao],
];
export default {
  props: { config: { type: Object, required: true } },
  methods: { providerOf },
  computed: {
    logo() {
      const match = (value) => families.find(([regex]) => regex.test(value || ""));
      return match(this.config.model) || match(this.config.name);
    },
  },
};
</script>
<style scoped>
img {
  flex: none;
  width: 17px;
  height: 17px;
  object-fit: contain;
}
.body--dark .mono { filter: invert(1); }
</style>
