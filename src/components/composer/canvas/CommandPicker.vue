<template>
  <label
    >已有命令
    <Picker
      label="已有命令"
      icon="extension"
      placeholder="选择要运行的命令"
      :options="
        commands.map((c) => ({
          value: c.code,
          label: c.explain || c.code,
          icon: c.icon ? 'img:' + c.icon : undefined,
        }))
      "
      :model-value="modelValue?.value"
      @update:model-value="$emit('update:modelValue', literal($event))"
    />
  </label>
  <small>运行时调用最新版本，返回命令日志列表。最长等待 60 秒。</small>
</template>
<script setup>
import Picker from "./Picker.vue";
import { computed } from "vue";
import { useCommandManager } from "js/commandManager";
import { literal } from "js/composer/core/document";
defineProps({ modelValue: Object });
defineEmits(["update:modelValue"]);
const { state, getAllQuickCommands } = useCommandManager();
if (!Object.keys(state.allQuickCommands).length) getAllQuickCommands();
const commands = computed(() =>
  Object.values(state.allQuickCommands)
    .map((c) => c.features)
    .filter((f) => f.code !== state.currentCommand?.features?.code)
);
</script>
