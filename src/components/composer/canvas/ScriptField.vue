<template>
  <div class="line">
    <b>JavaScript</b><q-space />
    <VariableMenu
      v-if="ports.length"
      label="插入变量"
      :ports="ports"
      @select="insert"
    />
    <small v-else>暂无上游变量</small>
  </div>
  <CodeEditor
    ref="editor"
    language="quickcommand"
    :options="{ ariaLabel: 'JavaScript', fontSize: 13 }"
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
  />
</template>
<script setup>
import { inject, ref, defineAsyncComponent } from "vue";
import { print, value } from "js/composer/core/ast";
import VariableMenu from "./VariableMenu.vue";
const CodeEditor = defineAsyncComponent(() =>
  import("components/editor/CodeEditor.vue")
);
defineProps({ modelValue: String });
defineEmits(["update:modelValue"]);
const editor = ref(),
  ports = inject("upstream", ref([]));
function insert(binding) {
  const text = print(
    value(binding, new Map(ports.value.map((p) => [p.id, p])))
  );
  editor.value?.replaceEditorSelection(text);
  editor.value?.focus();
}
</script>
