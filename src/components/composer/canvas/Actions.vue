<template>
  <div class="line actions nodrag" @click.stop>
    <button
      aria-label="运行节点"
      :disabled="n.disabled || ['break', 'continue'].includes(n.kind)"
      @click="act('test')"
    >
      <q-icon name="play_arrow" />
      <q-tooltip :delay="350">单独运行，不执行上游步骤</q-tooltip>
    </button>
    <button
      :aria-label="n.disabled ? '恢复节点' : '停用节点'"
      @click="act('toggle')"
    >
      <q-icon :name="n.disabled ? 'restart_alt' : 'power_settings_new'" />
      <q-tooltip :delay="350">{{ n.disabled ? "恢复" : "停用" }}</q-tooltip>
    </button>
    <button class="danger" aria-label="删除节点" @click="act('remove')">
      <q-icon name="delete_outline" />
      <q-tooltip :delay="350">删除</q-tooltip>
    </button>
    <button aria-label="更多操作">
      <q-icon name="more_horiz" />
      <q-menu class="composer-canvas action-menu" auto-close :offset="[0, 6]"
        ><q-list dense>
          <q-item
            clickable
            v-for="[key, icon, title] in options"
            :key="key"
            @click="act(key)"
            ><q-item-section avatar><q-icon :name="icon" /></q-item-section
            ><q-item-section
              ><q-item-label>{{ title }}</q-item-label>
              <q-item-label v-if="key === 'until'" caption
                >从流程开头执行到当前节点</q-item-label
              >
            </q-item-section></q-item
          >
        </q-list></q-menu
      >
      <q-tooltip :delay="350">更多</q-tooltip>
    </button>
  </div>
</template>
<script setup>
import { computed } from "vue";
const props = defineProps({ n: Object });
const emit = defineEmits(["action"]);
const act = (k) => emit("action", k);
const options = computed(() => [
  ...(!props.n.disabled && !["break", "continue"].includes(props.n.kind)
    ? [["until", "play_for_work", "运行到此处"]]
    : []),
  ["copy", "content_copy", "复制节点"],
  ["first", "vertical_align_top", "移至开头"],
  ...(props.n.output && props.n.wait !== "callback"
    ? [["print", "output", "在下一步显示输出"]]
    : []),
]);
</script>
<style scoped>
.actions {
  gap: 2px;
}
.actions button {
  padding: 5px;
  display: flex;
  align-items: center;
}
</style>
