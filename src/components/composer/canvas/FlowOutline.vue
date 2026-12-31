<template>
  <div
    class="outline"
    :class="{ editable, dense: editable && view.dense }"
    @dragend="resetDrag"
    @dragleave="leave"
  >
    <header class="line">
      <button
        v-if="editable"
        class="line jump"
        aria-label="返回画布"
        @click="$emit('canvas')"
      >
        <q-icon name="schema" />返回画布
      </button>
      <q-icon name="account_tree" /><b>积木视图</b
      ><small>{{ info.count }} 个节点</small><q-space />
      <button
        v-if="editable"
        class="line filter"
        aria-label="添加备注"
        @click="createNote()"
      >
        <q-icon name="sticky_note_2" />备注
      </button>
      <button
        v-if="editable"
        class="line filter"
        :class="{ on: view.dense }"
        :aria-pressed="view.dense"
        @click="view.dense = !view.dense"
      >
        <q-icon name="density_small" />紧凑模式
      </button>
      <button
        class="line filter"
        :class="{ on: only }"
        :aria-pressed="only"
        @click="only = !only"
      >
        <q-icon name="output" />节点输出 · {{ info.outputs }}
      </button>
    </header>
    <div class="tree" ref="tree">
      <div v-if="editable && notes.length" class="note-list">
        <FlowNote v-for="note in notes" :key="note.id" :note="note" />
      </div>
      <div
        class="line end"
        :class="{ landing: over === 'start' }"
        @dragover="dragOver($event, 'start')"
        @drop="drop($event, 'start', [])"
      >
        <button
          v-if="editable"
          class="jump"
          aria-label="从这里添加"
          @click="$emit('add', 'start', [], $event.currentTarget)"
        >
          <q-icon name="add" />
        </button>
        <q-icon name="play_circle" class="start" />开始
        <small v-if="info.flow.params.length"
          >传入 {{ info.flow.params.map((p) => p.label).join("、") }}</small
        >
      </div>
      <template v-for="r in rows" :key="r.id">
        <div
          v-if="
            r.id === selected ||
            r.id === step?.id ||
            !only ||
            r.ports?.length ||
            r.n?.sections ||
            r.target ||
            r.n?.kind === 'return'
          "
          class="step"
          :data-id="r.id"
          @dragover="dragOver($event, r.id)"
          @drop="drop($event, r.id, r.path)"
          :class="{
            muted: r.disabled,
            'platform-muted': unavailable(r.n?.op || r.n?.definition),
            selected: r.id === selected,
            landing: r.id === over,
            moving: dragging?.id === r.id,
            current: r.id === step?.id,
            executing:
              status === '执行中' &&
              (r.id === step?.id ||
                step?.sections?.includes(r.id) ||
                r.id === step?.section),
          }"
          :style="{ '--depth': r.depth }"
        >
          <span
            v-for="level in r.depth"
            :key="level"
            class="rail"
            :style="{ left: level * 22 + 'px' }"
            aria-hidden="true"
          />
          <div class="node" @click="choose(r)">
            <div v-if="editable" class="line tools" @click.stop>
              <Actions :n="r.n" @action="act(r, $event)" />
              <button
                class="jump locate"
                @click.stop="$emit('locate', r)"
                :aria-label="'定位' + r.n.label"
              >
                <q-icon name="my_location" />
              </button>
              <button
                class="jump"
                :aria-label="'在' + r.n.label + '后添加'"
                @click="add($event, r)"
              >
                <q-icon name="add" />
              </button>
            </div>
            <div class="line">
              <template v-if="editable">
                <span
                  draggable="true"
                  class="grip"
                  :aria-label="'拖动' + r.n.label"
                  @dragstart="drag($event, r)"
                >
                  <q-icon name="drag_indicator" /><q-tooltip
                    >拖到另一行下方调整执行顺序</q-tooltip
                  >
                </span>
                <button
                  v-if="r.n.sections?.length"
                  :aria-label="(folded.has(r.id) ? '展开' : '折叠') + r.n.label"
                  :aria-expanded="!folded.has(r.id)"
                  @click.stop="toggle(r)"
                >
                  <q-icon
                    :name="folded.has(r.id) ? 'chevron_right' : 'expand_more'"
                  />
                </button>
              </template>
              <span
                v-if="r.parentSection"
                class="route ellipsis"
                :title="r.parentSection.label"
                >{{ r.parentSection.label }}</span
              >
              <span class="badge" :style="{ background: color(r.n) }"
                ><q-icon :name="nodeIcon(r.n)"
              /></span>
              <EnvironmentStatus :target="r.n" badge />
              <div class="text line">
                <div class="line">
                  <button
                    v-if="editable"
                    class="row-name ellipsis"
                    @click.stop="choose(r)"
                    :title="r.n.label"
                  >
                    {{ r.n.label }}
                  </button>
                  <b v-else class="ellipsis"
                    >{{ r.n.label
                    }}<q-tooltip :delay="500">{{ r.n.label }}</q-tooltip></b
                  ><small v-if="r.disabled">停用</small
                  ><small v-else-if="r.n.wait === 'callback'">后台</small>
                </div>
                <small class="ellipsis" v-if="subtitle(r.n) !== '点击设置'"
                  >{{ subtitle(r.n)
                  }}<q-tooltip :delay="500">{{
                    subtitle(r.n)
                  }}</q-tooltip></small
                >
              </div>
              <button
                v-if="r.target"
                class="line jump"
                @click.stop="$emit('select', r.target.id)"
              >
                <q-icon name="functions" /><span class="ellipsis">{{
                  r.target.label
                }}</span
                ><q-icon name="arrow_forward" />
                <q-tooltip :delay="350">{{
                  "查看 " + r.target.label
                }}</q-tooltip>
              </button>
              <div
                v-if="r.n.sections?.length && !folded.has(r.id)"
                class="branches"
              >
                <button
                  v-for="s in r.n.sections"
                  :key="s.id"
                  class="line exit"
                  :class="{
                    landing: over === s.id,
                    traced: lanes?.has(s.id),
                    activeExit:
                      step?.section === s.id || step?.sections?.includes(s.id),
                  }"
                  :aria-label="'在' + s.label + '中添加'"
                  :title="s.label + ' · ' + s.nodes.length + ' 步'"
                  :disabled="!editable"
                  @click.stop="
                    emit('add', 'start', branchPath(r, s), $event.currentTarget)
                  "
                  @dragover.stop="dragOver($event, s.id)"
                  @drop.stop="drop($event, 'start', branchPath(r, s))"
                >
                  <span class="ellipsis">{{ s.label }}</span
                  ><q-icon v-if="editable" name="add" />
                </button>
              </div>
              <div class="ports" v-if="r.ports.length">
                <span v-for="p in r.ports" :key="p.id" class="line port">
                  <q-icon :name="outputIcon(r.n, p)" /><b class="ellipsis">{{
                    p.label || "未命名"
                  }}</b
                  ><code
                    v-if="(p.path || p.symbol) !== p.label"
                    class="ellipsis"
                    >{{ p.path || p.symbol }}</code
                  >
                  <q-tooltip :delay="500">{{
                    p.path || p.symbol
                  }}</q-tooltip></span
                >
                <span v-if="r.n.writeTo" class="line"
                  ><q-icon name="east" /><q-icon name="data_object" />{{
                    info.flow.locals.find((p) => p.id === r.n.writeTo)?.label ||
                    "变量已移除"
                  }}</span
                >
              </div>
              <span v-if="r.id === step?.id" class="line state" role="status">
                <q-spinner v-if="status === '执行中'" size="14px" />{{ status }}
              </span>
              <q-icon
                v-if="editable && records?.has(r.id)"
                name="timeline"
                color="primary"
              >
                <q-tooltip
                  >上次运行进入
                  {{ records.get(r.id).count }} 次，点击查看调试</q-tooltip
                >
              </q-icon>
              <small class="num">{{ String(r.number).padStart(2, "0") }}</small>
            </div>
          </div>
        </div>
      </template>
      <div class="empty" v-if="!info.count || (only && !info.outputs)">
        {{
          info.count
            ? "当前流程暂无可用输出"
            : editable
            ? "点击开始旁的加号添加节点，或从左侧拖入节点。"
            : "在画布添加节点后，这里会显示执行路径和输出。"
        }}
      </div>
      <div class="line end"><q-icon name="stop_circle" />结束</div>
    </div>
  </div>
</template>
<script setup>
import EnvironmentStatus from "./EnvironmentStatus.vue";
import { unavailable } from "js/composer/catalog";
import { ref, watchPostEffect, computed, inject, watch } from "vue";
import { view } from "js/composer/canvas/viewPreferences";
import FlowNote from "./FlowNote.vue";
import Actions from "./Actions.vue";
import {
  nodeIcon,
  outputIcon,
  color,
  useNodePreview,
} from "js/composer/canvas/nodePreview";
const props = defineProps({
  info: Object,
  editable: Boolean,
  selected: String,
  step: Object,
  status: String,
});
const tree = ref();
watchPostEffect(() => {
  if (props.step?.id)
    tree.value?.querySelector(".current")?.scrollIntoView({ block: "nearest" });
});
const emit = defineEmits([
  "select",
  "locate",
  "canvas",
  "choose",
  "add",
  "action",
  "insert",
  "reorder",
]);
const { records, lanes } = inject("trace", {});
const { notes, createNote } = inject("flowNotes", {});
const folded = ref(new Set());
watch(
  () => props.step?.id,
  (id) => {
    if (!props.editable || !id) return;
    const row = props.info.rows.find((r) => r.id === id);
    for (const parent of row?.path || []) folded.value.delete(parent.node);
  },
  { immediate: true }
);
const rows = computed(() => {
  const sections = new Map();
  const result = [];
  for (const row of props.info.rows) {
    if (row.section) {
      sections.set(row.id, row.section);
      continue;
    }
    if (props.editable && row.path.some((p) => folded.value.has(p.node)))
      continue;
    result.push({
      ...row,
      parentSection: sections.get(row.path.at(-1)?.section),
    });
  }
  return result;
});
function branchPath(row, section) {
  return [...row.path, { node: row.id, section: section.id }];
}
function choose(r) {
  if (props.editable) emit("choose", r.id, r.path);
}
function act(r, key) {
  choose(r);
  emit("action", key);
}
function add(event, r) {
  emit("add", r.id, r.path, event.currentTarget);
}
function toggle(r) {
  if (!folded.value.delete(r.id)) {
    folded.value.add(r.id);
    if (
      props.info.rows
        .find((row) => row.id === props.selected)
        ?.path.some((p) => p.node === r.id)
    )
      choose(r);
  }
}
watch(
  () => props.selected,
  (id) => {
    if (!props.editable || !id) return;
    const row = props.info.rows.find((r) => r.id === id);
    for (const step of row?.path || []) folded.value.delete(step.node);
  },
  { immediate: true }
);
watchPostEffect(() => {
  if (props.editable && props.selected && !props.step)
    tree.value
      ?.querySelector(".selected")
      ?.scrollIntoView({ block: "nearest" });
});
const dragging = ref(null),
  over = ref(null);
const paletteType = "application/x-quickcommand-action";
function drag(e, row) {
  dragging.value = row;
  e.dataTransfer.setData("application/x-quickcommand-node", row.id);
  e.dataTransfer.effectAllowed = "move";
}
function dragOver(e, id) {
  if (
    !props.editable ||
    !(dragging.value || e.dataTransfer.types.includes(paletteType))
  )
    return;
  e.preventDefault();
  over.value = id;
}
function leave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) over.value = null;
}
function resetDrag() {
  dragging.value = null;
  over.value = null;
}
function drop(e, after, path) {
  if (!props.editable) return;
  e.preventDefault();
  if (dragging.value) emit("reorder", dragging.value, after, path);
  else {
    const key = e.dataTransfer.getData(paletteType);
    if (key) emit("insert", after, path, key);
  }
  resetDrag();
}
const only = ref(false);
const { subtitle } = useNodePreview(
  () => props.info.flow.nodes,
  () => props.info.flow.locals
);
</script>
<style scoped>
.editable {
  flex: 1;
  container-type: inline-size;
}
.editable .node {
  cursor: pointer;
  padding: 8px;
  min-width: 360px;
}
.editable .node .row-name {
  max-width: 100%;
  padding: 2px 0;
  font-size: 13px;
  font-weight: 600;
  text-align: left;
}
.grip {
  cursor: grab;
  color: var(--sub);
  padding: 3px;
  display: inline-flex;
}
.grip i {
  pointer-events: none;
}
.moving {
  opacity: 0.45;
}
.landing {
  box-shadow: inset 0 -2px var(--blue);
}
.tools {
  float: right;
  gap: 4px;
  margin-left: 4px;
}
.tools :deep(.actions) {
  opacity: 0;
  max-width: 0;
  overflow: hidden;
  visibility: hidden;
  transform: translateX(5px);
  transition: opacity 120ms, transform 120ms, visibility 120ms;
}
.node:hover .tools :deep(.actions),
.node:focus-within .tools :deep(.actions) {
  max-width: 160px;
  visibility: visible;
  transform: none;
  opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
  .tools :deep(.actions) {
    transition: none;
  }
}
.dense.editable .node {
  padding: 2px 6px;
}
.dense .text > small,
.dense .port code {
  display: none;
}
.dense .step {
  padding-block: 1px;
}
.editable .node .tools > button {
  max-width: none;
}
.editable .node > .line:not(.tools) {
  min-height: 28px;
}
.editable .text {
  flex-wrap: wrap;
  gap: 2px;
}
.editable .text > .line:not(:only-child) {
  max-width: 100%;
}
.editable .text > small {
  flex-basis: 100%;
}
@container (max-width: 700px) {
  .editable .ports {
    display: none;
  }
  .editable .num {
    display: none;
  }
  .editable header {
    flex-wrap: wrap;
  }
}
.outline {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  background: var(--ground);
}
header {
  padding: 9px 16px;
  border-bottom: 1px solid var(--edge);
  background: var(--paper);
}
header > i,
.route,
.filter {
  color: var(--blue);
}
.filter {
  border: 1px solid var(--edge);
  font-size: 12px;
}
.tree {
  overflow: auto;
  padding: 12px 16px;
}
.end {
  font-weight: 600;
  font-size: 13px;
  color: var(--sub);
}
.end i {
  font-size: 20px;
}
.start {
  color: #14ab88;
}
.step,
.empty {
  padding: 2px 0 2px 14px;
  position: relative;
  margin-left: 9px;
  border-left: 1px solid var(--wire);
}
.step {
  padding-left: calc(14px + var(--depth) * 22px);
}
.rail {
  position: absolute;
  top: 0;
  bottom: 0;
  border-left: 1px solid var(--edge);
  pointer-events: none;
}
.step:before {
  content: "";
  position: absolute;
  left: calc(var(--depth) * 22px);
  top: 50%;
  width: 14px;
  border-top: 1px solid var(--wire);
}
.route {
  flex: none;
  max-width: 100px;
  font-size: 12px;
  font-weight: 600;
  padding-left: 4px;
}
.node {
  padding: 5px 9px;
  border: 1px solid var(--edge);
  border-radius: 8px;
  background: var(--base);
  min-width: 250px;
}
.state {
  white-space: nowrap;
  font-size: 12px;
  color: var(--sub);
}
.executing .state,
.executing .route {
  color: #d98711;
}
.executing .node {
  box-shadow: inset 0 0 0 2px #e59018;
  border-radius: 8px;
}
.badge {
  display: grid;
  place-items: center;
  width: 23px;
  height: 23px;
  color: white;
  border-radius: 6px;
  flex: none;
  font-size: 15px;
}
.text {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  margin-left: 1px;
}
.text > .line {
  flex: 0 0 auto;
  max-width: 100%;
}
.text > .line:not(:only-child) {
  max-width: 60%;
}
.text .line small {
  flex: none;
}
.text > small {
  min-width: 0;
}
.num {
  flex: none;
  font: 12px monospace;
}
.ports {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  justify-content: flex-end;
  max-width: 44%;
  min-width: 0;
  font-size: 12px;
  color: var(--sub);
}
.port {
  color: var(--blue);
  background: var(--wash);
  border-radius: 6px;
  padding: 1px 6px;
  gap: 4px;
  max-width: 100%;
}
.ports > span {
  max-width: 100%;
  overflow-wrap: anywhere;
}
.port code {
  color: var(--sub);
  font-size: 11px;
}
.port i {
  font-size: 15px;
}
.muted {
  opacity: 0.52;
}
.empty {
  font-size: 13px;
  color: var(--sub);
  padding-block: 30px;
}
.node button {
  max-width: 32%;
  padding: 2px 5px;
  font-size: 12px;
}
.note-list {
  display: flex;
  gap: 12px;
  overflow: auto;
  padding: 4px 0 12px;
}
.branches {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-width: 45%;
}
.node .branches .exit {
  gap: 2px;
  max-width: 100%;
  background: color-mix(in srgb, var(--blue) 8%, transparent);
  color: var(--blue);
  font-weight: 600;
  border-radius: 6px;
}
.node .branches .exit:hover,
.node .branches .traced {
  background: var(--wash);
  box-shadow: inset 0 0 0 1px var(--wire);
}
.node .branches .activeExit {
  color: #cf8214;
}
.editable .node {
  background: color-mix(in srgb, var(--base) 22%, transparent);
  border-color: transparent;
  border-bottom-color: var(--edge);
}
.editable .node:hover {
  background: color-mix(in srgb, var(--base) 55%, transparent);
}
.editable .step.selected .node {
  background: color-mix(in srgb, var(--blue) 13%, var(--paper));
  border-color: var(--wire);
}
.editable .tree {
  flex: 1;
  background: color-mix(in srgb, var(--base) 24%, transparent);
}
@container (max-width: 610px) {
  .editable header {
    padding: 7px 10px;
    gap: 4px;
  }
  .editable header > small,
  .editable header > i {
    display: none;
  }
  .editable header button {
    padding-inline: 6px;
  }
  .editable .text {
    min-width: 92px;
  }
  .editable .node > .line:not(.tools) {
    flex-wrap: wrap;
  }
  .branches {
    max-width: 100%;
    margin-left: auto;
  }
}
@container (max-width: 450px) {
  .editable header > b {
    display: none;
  }
}
</style>
