<template>
  <section v-if="request" class="approval">
    <strong>允许在本机运行{{ request.command?.program || "命令" }}？</strong>
    <div>{{ request.command?.features?.explain || request.code }}</div>
    <pre>{{ request.command?.cmd || JSON.stringify(request.command?.flows) || request.code }}<template v-if="request.input != null">{{ "\n输入：" + request.input }}</template></pre>
    <div class="row justify-end">
      <q-btn flat dense label="拒绝" @click="finish(false)" />
      <q-btn flat dense label="本次对话允许" @click="allowThread" />
      <q-btn
        unelevated
        dense
        color="primary"
        label="运行一次"
        @click="finish(true)"
      />
    </div>
  </section>
  <q-btn
    v-else-if="allowed"
    flat
    dense
    size="sm"
    icon="shield"
    label="本次对话已允许运行 · 撤销"
    @click="reset"
  />
</template>
<script setup>
import { ref, shallowRef, onBeforeUnmount } from "vue";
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
onBeforeUnmount(reset);
defineExpose({ ask, reset });
</script>
<style scoped>
.approval {
  margin: 0 10px;
  padding: 10px;
  border: 1px solid var(--q-primary-opacity-40);
  border-radius: 12px;
  max-height: 45%;
  overflow: auto;
  overflow-wrap: anywhere;
}
pre {
  white-space: pre-wrap;
  background: var(--ai-code);
  padding: 8px;
  border-radius: 6px;
  max-height: 96px;
  overflow: auto;
}
.row {
  gap: 6px;
}
.q-btn {
  font-size: 12px;
}
</style>
