<template><div ref="host" class="script-pad" @keydown.stop /></template>
<script setup>
import { onMounted, onBeforeUnmount, watch, ref } from "vue";
import { useQuasar } from "quasar";
const props = defineProps({
  modelValue: String,
  language: { type: String, default: "javascript" },
});
const emit = defineEmits(["update:modelValue"]);
const host = ref(),
  q = useQuasar();
let editor, api;
const theme = () => (q.dark.isActive ? "vs-dark" : "vs");
onMounted(async () => {
  api = await import("monaco-editor");
  if (!host.value) return;
  editor = api.editor.create(host.value, {
    value: props.modelValue || "",
    language: props.language,
    theme: theme(),
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    wordWrap: "on",
    fontSize: 13,
    lineNumbersMinChars: 3,
    padding: { top: 10 },
    ariaLabel: props.language === "json" ? "流程 JSON" : "JavaScript",
  });
  editor.onDidChangeModelContent(() =>
    emit("update:modelValue", editor.getValue())
  );
});
watch(
  () => q.dark.isActive,
  () => api?.editor.setTheme(theme())
);
watch(
  () => props.modelValue,
  (v) => {
    if (editor && editor.getValue() !== v) editor.setValue(v || "");
  }
);
onBeforeUnmount(() => {
  editor?.getModel()?.dispose();
  editor?.dispose();
});
</script>
<style scoped>
.script-pad {
  height: clamp(230px, 45vh, 600px);
  width: 100%;
  overflow: hidden;
  border: 1px solid var(--edge);
  border-radius: 12px;
  flex: none;
}
</style>
