<template>
  <div>
    <strong>运行命令与代码片段</strong>
    <q-btn-toggle
      class="run-mode"
      :model-value="modelValue.run"
      :options="modes"
      toggle-color="transparent"
      spread
      unelevated
      no-caps
      @update:model-value="
        $emit('update:modelValue', { ...modelValue, run: $event })
      "
    />
    <p class="text-caption q-mb-sm">
      {{ modes.find((option) => option.value === modelValue.run)?.hint }}
    </p>
    <q-separator class="q-mb-xs" />
    <q-item
      v-for="[key, label, detail] in options"
      :key="key"
      tag="label"
      class="permission-row"
    >
      <q-item-section
        ><q-item-label>{{ label }}</q-item-label
        ><q-item-label caption>{{ detail }}</q-item-label></q-item-section
      >
      <q-item-section side
        ><q-toggle
          dense
          :aria-label="label"
          :model-value="modelValue[key]"
          @update:model-value="
            $emit('update:modelValue', { ...modelValue, [key]: $event })
          "
      /></q-item-section>
    </q-item>
  </div>
</template>
<script setup>
defineProps({ modelValue: Object });
defineEmits(["update:modelValue"]);
const modes = [
  {
    value: "deny",
    label: "禁止",
    hint: "内置助手和外部 MCP 均不能执行，只能校验脚本。",
  },
  {
    value: "ask",
    label: "每次询问",
    hint: "内置助手执行前请求确认。外部 MCP 无法询问，禁止执行。",
  },
  {
    value: "allow",
    label: "允许",
    hint: "内置助手和外部 MCP 均可直接在本机执行，无需确认。",
  },
];
const options = [
  ["read", "读取", "查询命令列表和内容"],
  ["write", "写入", "创建、修改、恢复版本及启用或禁用命令"],
  ["delete", "删除", "删除命令和关联历史"],
];
</script>
<style scoped>
.run-mode {
  margin: 6px 0 2px;
  padding: 3px;
  border-radius: 8px;
  background: color-mix(in srgb, currentColor 6%, transparent);
}
.run-mode :deep(.q-btn) {
  font-size: 12px;
  min-height: 28px;
  border-radius: 6px;
}
.run-mode :deep(.q-btn[aria-pressed="true"]) {
  color: inherit !important;
  background: color-mix(in srgb, var(--q-primary) 10%, transparent) !important;
  box-shadow: inset 0 0 0 1px var(--q-primary);
  font-weight: 600;
}
.permission-row {
  padding: 5px 12px;
  margin-inline: -10px;
  border-radius: 9px;
}
.permission-row:hover,
.permission-row:focus-within {
  background: var(--wash);
}
</style>
