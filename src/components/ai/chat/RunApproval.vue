<template>
  <q-dialog :model-value="!!request" @update:model-value="finish(false)">
    <q-card v-if="request" class="approval">
      <strong
        >允许在本机运行{{
          request.command?.program ? " " + request.command.program : "命令"
        }}？</strong
      >
      <div class="q-mt-xs">
        {{ request.command?.features?.explain || request.code }}
      </div>
      <div v-if="request.renderHtml" class="text-warning">还将执行命令生成的 HTML 页面脚本，请确认内容可信。</div>
      <pre
        v-if="
          request.command || request.input != null
        ">{{ request.command?.cmd || JSON.stringify(request.command?.flows) }}<template v-if="request.input != null">{{ "\n输入：" + request.input }}</template></pre>
      <div class="row justify-end q-mt-md">
        <q-btn flat label="拒绝" @click="finish(false)" />
        <q-btn outline color="primary" label="运行一次" @click="finish(true)" />
        <q-btn
          unelevated
          color="primary"
          label="本次对话允许"
          @click="allowThread"
        />
      </div>
    </q-card>
  </q-dialog>
  <q-btn
    v-if="allowed"
    flat
    dense
    size="sm"
    icon="shield"
    label="本次对话已允许运行 · 撤销"
    @click="reset"
  />
</template>
<script setup>
import { ref, shallowRef, onBeforeUnmount, watch } from "vue";
const props = defineProps({ mode: [String, Boolean] });
const request = shallowRef(null),
  allowed = ref(false);
let resolve;
function ask(args) {
  if (allowed.value) return true;
  if (request.value) return false;
  request.value = args;
  return new Promise((done) => (resolve = done));
}
function finish(ok) {
  request.value = null;
  resolve?.(ok);
  resolve = null;
}
function allowThread() {
  allowed.value = true;
  finish(true);
}
function reset() {
  allowed.value = false;
  finish(false);
}
watch(() => props.mode, reset);
onBeforeUnmount(reset);
defineExpose({ ask, reset });
</script>
<style scoped>
.approval {
  width: 460px;
  padding: 20px;
  background: var(--utools-bg-color);
  border: 1px solid var(--q-primary-opacity-40);
  border-radius: 12px;
  max-height: 85vh;
  overflow: auto;
  overflow-wrap: anywhere;
}
pre {
  white-space: pre-wrap;
  background: color-mix(in srgb, var(--q-primary) 10%, transparent);
  padding: 8px;
  border-radius: 6px;
  max-height: 36vh;
  user-select: text;
  overflow: auto;
}
.row {
  gap: 6px;
}
.q-btn {
  font-size: 12px;
}
</style>
