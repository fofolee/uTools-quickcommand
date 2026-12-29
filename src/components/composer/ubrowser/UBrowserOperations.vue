<template>
  <div ref="root" class="ubrowser-operations">
    <div class="heading">
      <strong>网页操作</strong><small>{{ rows.length }} 步</small>
      <ActionPicker
        class="add"
        :label="moreLabel"
        @select="add($event, rows.length)"
        >{{ moreLabel }}</ActionPicker
      >
    </div>
    <div class="shortcuts">
      <button v-for="key in common" :key="key" @click="add(key, rows.length)">
        <q-icon :name="actions[key].icon" />{{ actions[key].label }}
      </button>
    </div>
    <div v-if="!rows.length" class="empty">
      <q-icon name="ads_click" size="24px" />
      <div>打开网址后，按顺序执行这里的操作</div>
      <small>试试先等待元素出现，再点击同一个元素。</small>
    </div>
    <Draggable
      v-else
      :model-value="rows"
      item-key="index"
      handle=".grip"
      :animation="150"
      class="steps"
      @update:model-value="reorder"
    >
      <template #item="{ element: r }">
        <div
          class="step"
          :class="{ expanded: open === r.index }"
          :data-step="r.index"
        >
          <div class="step-line">
            <span class="grip"
              ><q-icon name="drag_indicator" /><q-tooltip :delay="500"
                >拖动排序</q-tooltip
              ></span
            >
            <button
              class="step-title"
              :aria-expanded="open === r.index"
              @click="toggle(r.index)"
            >
              <span class="ordinal">{{ r.index + 1 }}</span>
              <q-icon :name="r.spec.icon || 'touch_app'" />
              <b>{{ r.spec.label }}</b>
              <span class="preview">{{ r.preview }}</span>
              <q-icon
                :name="open === r.index ? 'expand_less' : 'expand_more'"
              />
            </button>
          </div>
          <div v-if="open === r.index" class="step-body">
            <ParamInput
              v-if="r.spec.config?.length"
              :key="r.key"
              :configs="r.spec.config"
              :values="r.action.args"
              @update="(i, val) => change(r, i, val)"
            />
            <small
              v-if="r.spec.config?.some((f) => f.label?.includes('选择器'))"
              class="hint"
            >
              CSS 选择器示例 <code>#login</code> 或
              <code>.submit</code>，跨框架用
              <code>iframe &gt;&gt; input</code>。<template
                v-if="r.spec.config.some((f) => f.label === '点击方式')"
                >物理点击需要元素可见。</template
              >
            </small>
            <div class="tools">
              <ActionPicker
                label="在此步后插入"
                @select="add($event, r.index + 1)"
                >插入</ActionPicker
              >
              <button
                aria-label="复制此步"
                @click="insert(copy(r.action), r.index + 1)"
              >
                <q-icon name="content_copy" /> 复制
                <q-tooltip :delay="350">复制此步</q-tooltip>
              </button>
              <span />
              <button
                aria-label="上移"
                :disabled="!r.index"
                @click="move(r.index, -1)"
              >
                <q-icon name="arrow_upward" />
                <q-tooltip :delay="350">上移</q-tooltip>
              </button>
              <button
                aria-label="下移"
                :disabled="r.index === rows.length - 1"
                @click="move(r.index, 1)"
              >
                <q-icon name="arrow_downward" />
                <q-tooltip :delay="350">下移</q-tooltip>
              </button>
              <button
                class="danger"
                aria-label="删除此步"
                @click="remove(r.index)"
              >
                <q-icon name="delete_outline" />
                <q-tooltip :delay="350">删除此步</q-tooltip>
              </button>
            </div>
          </div>
        </div>
      </template>
    </Draggable>
    <ActionPicker
      v-if="rows.length"
      class="append"
      :label="'在末尾添加 · ' + moreLabel"
      @select="add($event, rows.length)"
      >{{ moreLabel }}</ActionPicker
    >
  </div>
</template>
<script setup>
import { computed, ref, nextTick } from "vue";
import Draggable from "vuedraggable";
import { ubrowserOperationConfigs as actions } from "js/composer/ubrowserConfig";
import { copy } from "js/composer/core/document";
import ParamInput from "../param/ParamInput.vue";
import ActionPicker from "./ActionPicker.vue";

const props = defineProps({ modelValue: { type: Array, default: () => [] } });
const emit = defineEmits(["update:model-value"]);
const common = ["waitElement", "click", "input", "waitTime"];
const moreLabel = "更多操作";
const open = ref(-1);
function preview(key, args = []) {
  if (key === "waitTime") return args[0] != null ? args[0] + " 毫秒" : "";
  if (key.endsWith("At") || key === "scrollToPosition")
    return args.slice(0, 2).join(", ");
  const first = args[0]?.value;
  if (!first) return "";
  if (key === "waitElement" && args[1] === false) return first + " 消失";
  if (key === "check") return first + (args[1] ? " 选中" : " 取消选中");
  if (["input", "setValue"].includes(key) && args[1]?.value)
    return first + " → " + args[1].value;
  return first;
}
const rows = computed(() =>
  props.modelValue.map((action, index) => {
    const key = action.key || action.value || "";
    return {
      index,
      key,
      action,
      spec: actions[key] || { label: action.value },
      preview: preview(key, action.args),
    };
  })
);
function toggle(index) {
  if (open.value === index) open.value = -1;
  else reveal(index);
}
function reveal(index) {
  open.value = index;
  nextTick(() =>
    root.value
      ?.querySelector('[data-step="' + index + '"]')
      ?.scrollIntoView({ block: "nearest" })
  );
}
const root = ref();
function reorder(list) {
  const index = list.findIndex((row) => row.index === open.value);
  open.value = index;
  emit(
    "update:model-value",
    list.map((row) => row.action)
  );
}
function move(index, delta) {
  const list = [...rows.value];
  list.splice(index + delta, 0, ...list.splice(index, 1));
  reorder(list);
  reveal(index + delta);
}
function add(key, index) {
  const { value, config = [] } = actions[key];
  const args = config.map((field) =>
    field.defaultValue == null ? undefined : copy(field.defaultValue)
  );
  insert({ key, value, args }, index);
}
function insert(item, index) {
  const list = [...props.modelValue];
  list.splice(index, 0, item);
  emit("update:model-value", list);
  reveal(index);
}
function remove(index) {
  open.value = -1;
  emit(
    "update:model-value",
    props.modelValue.filter((_, i) => i !== index)
  );
}
function change(row, i, val) {
  const list = [...props.modelValue],
    args = [...row.action.args];
  args[i] = val;
  list[row.index] = { ...row.action, args };
  emit("update:model-value", list);
}
</script>
<style scoped>
.heading,
.step-line,
.tools,
.step-title,
.shortcuts,
.shortcuts button,
.tools button,
.add,
.append {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.heading {
  margin-bottom: 10px;
}
.heading small {
  background: var(--soft);
  border-radius: 6px;
  padding: 1px 6px;
}
.heading .add {
  margin-left: auto;
  color: var(--blue);
  background: var(--wash);
  font-weight: 600;
}
.shortcuts {
  margin-bottom: 8px;
  flex-wrap: wrap;
}
.shortcuts button {
  flex: auto;
  justify-content: center;
  gap: 3px;
  font-size: 12px;
  background: var(--base);
  border: 1px solid var(--edge);
  padding: 7px 4px;
}
.shortcuts button i,
.step-title i:first-of-type,
.empty i {
  color: var(--blue);
}
.shortcuts button:hover,
.append:hover,
.step-title:hover {
  background: var(--wash);
}
.steps {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
}
.step {
  border: 1px solid var(--edge);
  border-radius: 10px;
  background: var(--base);
  scroll-margin: 8px;
}
.step.expanded {
  border-color: var(--wire);
  box-shadow: 0 2px 9px var(--soft);
}
.step-line {
  gap: 0;
}
.grip {
  display: grid;
  place-content: center;
  width: 24px;
  align-self: stretch;
  cursor: grab;
  font-size: 17px;
  color: var(--sub);
  opacity: 0.6;
}
.step-title {
  flex: 1;
  padding: 7px 7px 7px 0;
  gap: 7px;
}
.ordinal {
  width: 22px;
  border-radius: 6px;
  color: var(--blue);
  background: var(--wash);
  font-weight: 600;
  line-height: 22px;
  font-size: 12px;
}
.step-title b {
  font-weight: 550;
}
.preview {
  flex: 1;
  text-align: left;
  color: var(--sub);
  font-size: 12px;
  text-overflow: ellipsis;
  overflow: hidden;
}
.step-title i:last-child {
  color: var(--sub);
}
.step-body {
  padding: 8px 12px 6px;
}
.hint {
  display: block;
  margin-top: 9px;
}
.tools {
  border-top: 1px solid var(--edge);
  padding-top: 6px;
  margin-top: 10px;
  color: var(--sub);
}
.tools span {
  flex: 1;
}
.tools button {
  padding: 6px;
  font-size: 12px;
  gap: 3px;
}
.empty,
.append {
  width: 100%;
  text-align: center;
  border: 1px dashed var(--wire);
  border-radius: 9px;
  color: var(--sub);
  font-size: 13px;
}
.empty {
  padding: 22px 6px;
  line-height: 2;
}
.append {
  justify-content: center;
  color: var(--blue);
  margin-top: 8px;
}
</style>
