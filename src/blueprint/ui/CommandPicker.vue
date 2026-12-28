<template>
  <label
    >已有命令
    <select
      :value="modelValue?.value || ''"
      @change="$emit('update:modelValue', literal($event.target.value))"
    >
      <option value="" disabled>选择要运行的命令</option>
      <option v-for="c in commands" :key="c.code" :value="c.code">
        {{ c.explain || c.code }}
      </option>
    </select>
  </label>
  <small>运行时调用最新版本，返回命令日志列表。最长等待 60 秒。</small>
</template>
<script setup>
import { computed } from "vue";
import { useCommandManager } from "js/commandManager";
import { literal } from "../core/document";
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
