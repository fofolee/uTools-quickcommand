<template>
  <div>
    <strong>Agent 权限</strong>
    <p class="text-caption q-mt-sm">
      工作台与外部 MCP 共用本机权限。运行开关还控制编辑器助手的脚本执行。
    </p>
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
const options = [
  ["read", "读取", "查询命令列表和内容"],
  ["write", "写入", "创建、修改、恢复版本及启用或禁用命令"],
  ["run", "运行", "执行已保存的命令和临时脚本"],
  ["delete", "删除", "删除命令和关联历史"],
];
</script>
<style scoped>
.permission-row {
  padding: 8px 12px;
  margin-inline: -12px;
  border-radius: 9px;
}
</style>
