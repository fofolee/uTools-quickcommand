<template>
  <div class="ubrowser-editor">
    <UBrowserBasic
      :model-value="argvs.goto"
      @update:model-value="update('goto', $event)"
    />
    <UBrowserOperations
      :key="modelValue.id"
      :model-value="argvs.operations"
      @update:model-value="update('operations', $event)"
    />
    <UBrowserRun
      :model-value="argvs.run"
      @update:model-value="update('run', $event)"
    />
  </div>
</template>

<script setup>
import { computed, onMounted } from "vue";
import UBrowserBasic from "./UBrowserBasic.vue";
import UBrowserOperations from "./UBrowserOperations.vue";
import UBrowserRun from "./UBrowserRun.vue";
import { generateUBrowserCode } from "js/composer/generateUBrowserCode";
import { stringifyArgv } from "js/composer/formatString";

const props = defineProps({ modelValue: { type: Object, required: true } });
const emit = defineEmits(["update:model-value"]);
const argvs = computed(() => ({
  goto: {},
  operations: [],
  run: {},
  ...props.modelValue.argvs,
}));
function update(key, value) {
  const next = key ? { ...argvs.value, [key]: value } : argvs.value;
  emit("update:model-value", {
    ...props.modelValue,
    argvs: next,
    summary: "访问 " + stringifyArgv(next.goto?.url || ""),
    code: generateUBrowserCode(next),
  });
}
onMounted(() => {
  if (!props.modelValue.code) update();
});
</script>

<style scoped>
.ubrowser-editor {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
}
.ubrowser-editor :deep(summary) {
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--sub);
  font-size: 13px;
  padding: 6px 0;
}
.ubrowser-editor :deep(summary::-webkit-details-marker) {
  display: none;
}
.ubrowser-editor :deep(summary i:first-child) {
  color: var(--blue);
  font-size: 17px;
}
.ubrowser-editor :deep(summary i:last-child) {
  margin-left: auto;
  font-size: 18px;
}
.ubrowser-editor :deep(details[open] > summary i:last-child) {
  transform: rotate(180deg);
}
.ubrowser-editor :deep(summary:hover) {
  color: var(--blue);
}
</style>
