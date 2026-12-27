<template>
  <div class="created-command row items-center no-wrap">
    <template v-if="command">
      <img :src="command.features.icon" alt="" width="26" height="26" />
      <strong class="col ellipsis">{{ command.features.explain }}</strong>
      <q-btn flat dense icon="my_location" label="定位" @click="action('locate')" />
      <q-btn flat dense icon="edit" label="编辑" @click="action('edit')" />
      <q-btn
        unelevated
        dense
        color="primary"
        :icon="isWidget ? 'open_in_new' : 'play_arrow'"
        :label="isWidget ? '显示' : '运行'"
        @click="action('run')"
      />
    </template>
    <span v-else>此命令已不在列表中</span>
  </div>
</template>
<script setup>
import { computed } from "vue";
import { useCommandManager } from "js/commandManager";
import { isWidgetCommand } from "js/commandRules";
const props = defineProps({ code: { type: String, required: true } });
const emit = defineEmits(["action"]);
const { state } = useCommandManager();
const command = computed(() => state.allQuickCommands[props.code]);
const isWidget = computed(() => isWidgetCommand(command.value));
function action(type) {
  if (command.value) emit("action", { type, data: props.code });
}
</script>
<style scoped>
.created-command {
  gap: 10px;
  padding: 10px 5px 4px;
  margin-top: 5px;
  border-top: 1px solid var(--border-color);
  font-size: 13px;
}
.q-btn {
  border-radius: 7px;
  font-size: 12px;
  padding: 4px 9px;
}
.created-command :deep(.q-icon) {
  font-size: 16px;
}
</style>
