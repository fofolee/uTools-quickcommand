<template>
  <textarea
    v-if="fallback"
    :aria-label="editorLabel"
    :value="modelValue"
    @input="emit('update:modelValue', $event.target.value)"
    @keydown.stop
    class="script-pad"
  />
  <div v-else ref="host" class="script-pad" @keydown.stop />
</template>
<script setup>
import { onMounted, onBeforeUnmount, watch, ref } from "vue";
import { useQuasar } from "quasar";
const props = defineProps({
  modelValue: String,
  language: { type: String, default: "javascript" },
});
const emit = defineEmits(["update:modelValue"]);
const fallback = ref(false),
  host = ref(),
  q = useQuasar();
const editorLabel = props.language === "json" ? "流程 JSON" : "JavaScript";
let editor, api;
const theme = () => (q.dark.isActive ? "vs-dark" : "vs");
onMounted(async () => {
  try {
    const [monaco, js] = await Promise.all([
      import("monaco-editor"),
      import("monaco-editor/esm/vs/basic-languages/javascript/javascript.js"),
    ]);
    api = monaco;
    if (!host.value) return;
    // Tokenize previews without starting project-wide TypeScript diagnostics.
    const language =
      props.language === "javascript" ? "blueprint-js" : props.language;
    if (
      language === "blueprint-js" &&
      !api.languages.getLanguages().some((l) => l.id === language)
    ) {
      api.languages.register({ id: language });
      api.languages.setLanguageConfiguration(language, js.conf);
      api.languages.setMonarchTokensProvider(language, js.language);
    }
    editor = api.editor.create(host.value, {
      value: props.modelValue || "",
      language,
      theme: theme(),
      automaticLayout: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      wordWrap: props.modelValue?.length > 100000 ? "off" : "on",
      foldingStrategy: "indentation",
      fontSize: 13,
      lineNumbersMinChars: 3,
      padding: { top: 10 },
      ariaLabel: editorLabel,
    });
    editor.onDidChangeModelContent(() =>
      emit("update:modelValue", editor.getValue())
    );
  } catch {
    fallback.value = true;
  }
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
  const model = editor?.getModel();
  editor?.dispose();
  model?.dispose();
});
</script>
<style scoped>
.script-pad {
  height: clamp(230px, 45vh, 600px);
  width: 100%;
  contain: strict;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--edge);
  border-radius: 12px;
  flex: none;
}
textarea.script-pad {
  overflow: auto;
  font: 13px monospace;
}
</style>
