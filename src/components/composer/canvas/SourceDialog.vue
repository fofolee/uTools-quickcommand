<template>
  <q-btn flat dense icon="code" label="代码" @click="open" />
  <q-dialog v-model="visible">
    <q-card style="width: 850px; max-width: 92vw">
      <q-card-section class="row items-center"
        ><b>JavaScript 与编排互转</b><q-space /><q-btn
          flat
          dense
          icon="close"
          v-close-popup
      /></q-card-section>
      <q-card-section class="q-pt-none">
        <q-input
          v-model="source"
          type="textarea"
          outlined
          input-style="font:14px/1.6 monospace;height:52vh;white-space:pre"
          spellcheck="false"
          @update:model-value="error = ''"
        />
        <div class="q-mt-sm text-caption">
          应用将替换所有流程。可识别的调用和条件会拆成节点，其他语句保留为注入代码。修改代码可能丢失注释、禁用步骤和布局。
        </div>
        <div v-if="error" class="text-negative">{{ error }}</div>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn
          v-if="backup"
          flat
          label="恢复上次转换前的画布"
          @click="restore"
        />
        <q-btn flat label="复制代码" @click="copy" />
        <q-btn flat label="取消" v-close-popup />
        <q-btn color="primary" label="应用到画布" @click="apply" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>
<script setup>
import { ref, shallowRef } from "vue";
import { copyToClipboard } from "quasar";
import { generateFlowsCode } from "js/composer/generateCode";
import { parseCode } from "js/composer/parseCode";
import { findCommandByValue } from "js/composer/composerConfig";
const props = defineProps({ flows: Array }),
  emit = defineEmits(["replace"]);
const visible = ref(false),
  source = ref(""),
  error = ref("");
const backup = shallowRef();
function restore() {
  emit("replace", backup.value);
  backup.value = null;
  visible.value = false;
}
function open() {
  source.value = generateFlowsCode(props.flows);
  visible.value = true;
  error.value = "";
}
async function copy() {
  try {
    await copyToClipboard(source.value);
  } catch {
    error.value = "复制失败，请手动复制";
  }
}
function apply() {
  try {
    const flows = parseCode(source.value, findCommandByValue, props.flows);
    if (flows !== props.flows)
      backup.value = window.lodashM.cloneDeep(props.flows);
    emit("replace", flows);
    visible.value = false;
  } catch (e) {
    error.value = e.message;
  }
}
</script>
