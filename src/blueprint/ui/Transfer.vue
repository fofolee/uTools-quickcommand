<template>
  <q-dialog :model-value="true" @show="start" @hide="$emit('close')">
    <q-card class="bp transfer stack">
      <div class="line">
        <strong>脚本与编排</strong><q-space /><button
          aria-label="关闭"
          v-close-popup
        >
          <q-icon name="close" />
        </button>
      </div>
      <div class="switcher">
        <button :class="{ on: !json }" @click="json = false">
          <q-icon name="code" /> JavaScript</button
        ><button :class="{ on: json }" @click="openJSON">
          <q-icon name="data_object" /> 流程 JSON
        </button>
      </div>
      <div v-if="!json && !ready" class="loading line">
        <q-spinner size="20px" />正在生成脚本…
      </div>
      <ScriptPad
        v-else-if="!json"
        v-model="texts[0]"
        @update:model-value="error = ''"
      />
      <textarea
        v-else
        spellcheck="false"
        :aria-label="json ? '流程 JSON' : 'JavaScript'"
        v-model="texts[Number(json)]"
        @input="error = ''"
      />
      <small>{{
        json
          ? "支持粘贴完整历史命令或 flows 数组。只导入流程，不修改名称、触发方式和原命令。"
          : "修改脚本后将重新解析结构，不支持的语句保留为脚本。手动布局、禁用节点和备注可能丢失。"
      }}</small>
      <div class="danger" v-if="error">{{ error }}</div>
      <div class="line">
        <button :disabled="!json && !ready" @click="copy">复制</button
        ><q-space /><button v-close-popup>取消</button
        ><button class="primary" :disabled="!json && !ready" @click="apply">
          应用到画布
        </button>
      </div>
    </q-card>
  </q-dialog>
</template>
<script setup>
import ScriptPad from "./ScriptPad.vue";
import { useScriptPreview } from "./useScriptPreview";
import { copyToClipboard } from "quasar";
import { importScript } from "../core/importScript";
import { compile } from "../core/compile";
import { upgrade } from "../core/legacy";
import { lookup } from "../catalog";
const props = defineProps({ flows: Array });
const emit = defineEmits(["apply", "close"]);
const { json, texts, error, start, openJSON, ready } = useScriptPreview(
  props.flows
);
function apply() {
  try {
    let result;
    if (json.value) {
      const data = JSON.parse(texts.value[1]);
      const flows = Array.isArray(data) ? data : data.flows;
      if (
        !Array.isArray(flows) ||
        !flows.length ||
        flows.some(
          (f) => !Array.isArray(f?.version === 2 ? f.nodes : f?.commands)
        )
      )
        throw Error("未找到编排流程");
      result = upgrade(flows, lookup);
    } else result = importScript(texts.value[0], lookup, props.flows);
    compile(result);
    emit("apply", result);
  } catch (e) {
    error.value = e.message;
  }
}
async function copy() {
  try {
    await copyToClipboard(texts.value[Number(json.value)]);
  } catch {
    error.value = "请手动复制文本";
  }
}
</script>
<style scoped>
.transfer {
  width: 840px;
  max-width: 92vw;
  padding: 20px;
}
.loading {
  height: 45vh;
  justify-content: center;
  color: var(--sub);
}
.transfer > textarea {
  height: 50vh;
  font: 13px/1.6 monospace;
  white-space: pre;
}
</style>
