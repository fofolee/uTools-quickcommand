<template>
  <article
    class="tile"
    :class="{ chosen, off: action.disabled, entry: !action.value }"
    :style="{ '--tone': tone }"
  >
    <Handle v-if="action.value" type="target" :position="Position.Left" />
    <div class="row items-center no-wrap">
      <span class="stamp"><q-icon :name="icon" size="19px" /></span>
      <strong class="ellipsis col">{{ title }}</strong>
      <span v-if="action.disabled" class="muted">已禁用</span>
      <small v-else-if="number">{{ String(number).padStart(2, "0") }}</small>
    </div>
    <div class="caption ellipsis">{{ hint }}</div>
    <div v-if="outputs.length" class="result ellipsis">
      ↳ {{ outputs.join(" · ") }}
    </div>
    <button
      v-if="action.value && action.commandType !== 'end'"
      class="trash nodrag"
      aria-label="删除节点"
      title="删除节点 (Delete)"
      @click.stop="$emit('remove')"
    >
      <q-icon name="delete_outline" size="16px" />
    </button>
    <Handle type="source" :position="Position.Right" />
    <button
      class="plus nodrag"
      aria-label="在此添加节点"
      @click.stop="$emit('add')"
    >
      <q-icon name="add" size="15px" />
    </button>
  </article>
</template>
<script setup>
import { computed } from "vue";
import { Handle, Position } from "@vue-flow/core";
import { names } from "js/composer/workflow/variables";
import {
  availableCommands,
  commandCategories,
} from "js/composer/composerConfig";
const props = defineProps({ action: Object, chosen: Boolean, number: Number });
defineEmits(["remove", "add"]);
const kind = computed(() => props.action.value);
const category = computed(() => {
  const type = availableCommands.find((c) => c.value === kind.value)?.type;
  return commandCategories.find((g) => g.label === type);
});
const icon = computed(() =>
  !kind.value
    ? "play_arrow"
    : props.action.call
    ? "functions"
    : props.action.commandType === "end"
    ? "merge"
    : kind.value === "quickcomposer.invoke"
    ? "extension"
    : category.value?.icon || "bolt"
);
const tone = computed(() =>
  !kind.value
    ? "#099e84"
    : props.action.isControlFlow
    ? "#8555df"
    : kind.value === "console.log"
    ? "#e58b21"
    : kind.value === "injectJs"
    ? "#47546e"
    : "#4076eb"
);
const outputs = computed(() =>
  props.action.asyncMode === "then" ? [] : names(props.action.outputVariable)
);
const title = computed(() => {
  const a = props.action;
  return a.commandType === "end"
    ? a.label + "结束"
    : a.subCommands?.find((s) => s.value === a.commandType)?.label ||
        a.label ||
        a.value;
});
const hint = computed(() => {
  const a = props.action;
  if (!a.value) return "从这里开始运行";
  if (a.isCollapsed && a.chainId) return "已折叠 · 点击展开设置";
  if (a.userComments) return a.userComments;
  if (a.commandType === "end") return "继续执行后续步骤";
  if (a.commandType === "else") return "以上条件都不满足";
  if (a.commandType === "if" || a.commandType === "else if")
    return a.argvs?.condition || a.code;
  if (a.value === "console.log" && a.argvs?.[0])
    return (
      (a.argvs[0].isString ? "" : "引用 · ") + a.argvs[0].value || "填写消息"
    );
  return a.summary || a.code || "点击设置参数";
});
</script>
<style scoped>
.tile {
  width: 224px;
  border: 1px solid var(--stroke);
  border-radius: 14px;
  background: var(--sheet);
  padding: 13px;
  box-shadow: 0 2px 5px #182f5210, 0 6px 14px #182f5206;
  position: relative;
  cursor: grab;
  color: var(--ink);
}
.entry {
  width: 186px;
}
.tile:hover,
.chosen {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px #467afd22, 0 4px 12px #182f5210;
}
.stamp {
  background: var(--tone);
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  color: white;
  margin-right: 9px;
}
strong {
  font-size: 14px;
  font-weight: 600;
}
small,
.caption,
.muted {
  color: var(--hint);
  font-size: 12px;
}
.caption {
  margin-top: 10px;
  background: var(--soft);
  border-radius: 6px;
  padding: 5px 8px;
  font-family: inherit;
}
.result {
  margin: 7px 4px 0;
  font: 12px monospace;
  color: var(--accent);
}
.tile .trash,
.tile .plus {
  position: absolute;
  cursor: pointer;
  background: var(--sheet);
  border: 1px solid var(--stroke);
  color: var(--hint);
  border-radius: 7px;
  display: grid;
  place-items: center;
  padding: 3px;
  opacity: 0;
  box-shadow: 0 2px 4px #17255a12;
}
.tile .trash {
  top: -15px;
  right: 6px;
  color: #da4754;
}
.tile .plus {
  right: -42px;
  top: calc(50% - 11px);
  color: var(--accent);
}
.tile:hover button,
.chosen button,
.entry button,
button:focus {
  opacity: 1;
}
.off {
  opacity: 0.62;
}
.tile :deep(.vue-flow__handle) {
  background: var(--sheet);
  border: 2px solid #91a5c7;
  width: 12px;
  height: 12px;
  border-radius: 50%;
}
.tile :deep(.vue-flow__handle-right) {
  background: var(--accent);
  border-color: var(--sheet);
}
</style>
