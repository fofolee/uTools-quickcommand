<template>
  <section
    ref="area"
    tabindex="0"
    class="workspace"
    @keydown="key"
    @dragover.prevent
    @drop.prevent="drop"
    :style="{
      backgroundPosition: viewport.x + 'px ' + viewport.y + 'px',
      backgroundSize:
        Math.max(10, 22 * viewport.zoom) +
        'px ' +
        Math.max(10, 22 * viewport.zoom) +
        'px',
    }"
  >
    <VueFlow
      :nodes="nodes"
      :edges="edges"
      :delete-key-code="null"
      :min-zoom="0.1"
      :max-zoom="2"
      :nodes-connectable="true"
      :edges-updatable="false"
      @nodes-initialized="fit()"
      @node-click="select($event.node.id)"
      @pane-click="select(null)"
      @node-drag-stop="commitPositions"
      @connect="$emit('connect', $event)"
    >
      <template #node-step="{ id }"
        ><NodeTile
          :action="actions.get(id)"
          v-if="actions.has(id)"
          :number="numbers.get(id)"
          :chosen="id === selected"
          @remove="$emit('remove', id)"
          @add="$emit('add', id)"
      /></template>
      <template #edge-detour="p">
        <path
          class="vue-flow__edge-path"
          :d="route(p)"
          :marker-end="p.markerEnd"
          style="stroke-dasharray: 5 4"
        />
        <text
          :x="(p.sourceX + p.targetX) / 2"
          :y="height(p) - 7"
          text-anchor="middle"
          fill="currentColor"
          font-size="12"
          >{{ p.label }}</text
        >
      </template>
    </VueFlow>
    <div v-if="!steps.length" class="starter">
      <b>添加第一个节点</b>
      <span>从左侧拖入操作，或试试一个示例</span>
      <q-btn
        flat
        dense
        color="primary"
        icon="call_split"
        label="试用条件分支"
        @click="$emit('example')"
      />
    </div>
    <div class="dock row items-center no-wrap">
      <q-btn
        flat
        dense
        icon="remove"
        aria-label="缩小"
        @click="zoomOut()"
      /><span>{{ Math.round(viewport.zoom * 100) }}%</span>
      <q-btn flat dense icon="add" aria-label="放大" @click="zoomIn()" />
      <q-btn
        flat
        dense
        icon="fit_screen"
        aria-label="适应画布"
        @click="fit(true)"
        ><q-tooltip>适应画布</q-tooltip></q-btn
      >
      <q-separator vertical inset class="q-mx-xs" />
      <q-btn
        flat
        dense
        icon="auto_awesome_mosaic"
        label="整理"
        @click="$emit('arrange')"
      />
    </div>
  </section>
</template>
<script setup>
import { computed, ref, nextTick, onMounted, onBeforeUnmount } from "vue";
import { VueFlow, useVueFlow, MarkerType } from "@vue-flow/core";
import "@vue-flow/core/dist/style.css";
import { layout } from "js/composer/workflow/layout";
import NodeTile from "./NodeTile.vue";
const props = defineProps({ steps: Array, selected: String, commands: Array });
const emit = defineEmits([
  "select",
  "remove",
  "add",
  "arrange",
  "connect",
  "drop",
  "position",
  "example",
]);
const area = ref();
const { viewport, zoomIn, zoomOut, project, setCenter } = useVueFlow();
const view = computed(() => layout(props.steps));
const numbers = computed(
  () => new Map(props.commands.map((c, i) => [c.id, i + 1]))
);
const actions = computed(
  () =>
    new Map([
      ["entry", { label: "开始" }],
      ...props.commands.map((c) => [c.id, c]),
    ])
);
const nodes = computed(() => [
  { id: "entry", position: { x: 0, y: 0 }, type: "step", draggable: false },
  ...view.value.nodes.map(({ action, x, y }) => ({
    id: action.id,
    position: { ...(action.position || { x, y }) },
    type: "step",
  })),
]);
const edges = computed(() =>
  view.value.edges.map(({ source, target, label, kind }, i) => ({
    id: source + target + i,
    source,
    target,
    label,
    type: ["back", "skip"].includes(kind) ? "detour" : "default",
    markerEnd: { type: MarkerType.ArrowClosed, color: "#8ea5c6" },
    updatable: false,
  }))
);
function height(p) {
  return p.label === "下一轮"
    ? Math.max(p.sourceY, p.targetY) + 98
    : Math.min(p.sourceY, p.targetY) - 89;
}
function route(p) {
  const { sourceX: x, sourceY: y, targetX: a, targetY: b } = p,
    h = height(p);
  return (
    "M" +
    x +
    " " +
    y +
    " C" +
    (x + 50) +
    " " +
    y +
    " " +
    (x + 50) +
    " " +
    h +
    " " +
    x +
    " " +
    h +
    " H" +
    a +
    " C" +
    (a - 50) +
    " " +
    h +
    " " +
    (a - 50) +
    " " +
    b +
    " " +
    a +
    " " +
    b
  );
}
let frame, observer;
onMounted(() => {
  observer = new ResizeObserver(() => fit());
  observer.observe(area.value);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  cancelAnimationFrame(frame);
});
function fit(overview = false) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (!area.value) return;
    if (!props.steps.length) return setCenter(92, 115, { zoom: 1 });
    const xs = nodes.value.map((n) => n.position.x),
      ys = nodes.value.map((n) => n.position.y);
    const x = Math.min(...xs),
      y = Math.min(...ys),
      width = Math.max(...xs) - x + 224,
      height = Math.max(...ys) - y + 114;
    const zoom = Math.min(
      1,
      (area.value.clientWidth - 88) / width,
      (area.value.clientHeight - 168) / height
    );
    const target = nodes.value.find((n) => n.id === props.selected);
    if (!overview && target && zoom < 0.8) {
      setCenter(target.position.x + 112, target.position.y + 48, {
        zoom: Math.min(1.25, Math.max(0.88, viewport.value.zoom)),
      });
    } else
      setCenter(x + width / 2, y + height / 2, { zoom: Math.max(0.12, zoom) });
  });
}
function select(id) {
  area.value.focus({ preventScroll: true });
  emit("select", id);
}
function key(e) {
  if (e.target.closest("input,textarea,[contenteditable=true],button")) return;
  if (e.key === "Escape") select(null);
  if (!e.repeat && props.selected && ["Backspace", "Delete"].includes(e.key)) {
    e.preventDefault();
    emit("remove", props.selected);
  }
}
function commitPositions({ nodes }) {
  emit(
    "position",
    nodes.map((n) => [n.id, { x: n.position.x, y: n.position.y }])
  );
}
function drop(e) {
  const value = e.dataTransfer.getData("qc-node");
  if (!value) return;
  const r = area.value.getBoundingClientRect(),
    p = project({ x: e.clientX - r.left, y: e.clientY - r.top });
  emit("drop", value, { x: p.x - 112, y: p.y - 45 });
}
defineExpose({ fit });
</script>
<style scoped>
.workspace {
  outline: none;
  position: relative;
  min-width: 0;
  flex: 1;
  background-color: var(--ground);
  background-image: radial-gradient(var(--dot) 1px, transparent 1.2px);
}
.workspace :deep(.vue-flow__edge-path) {
  stroke: #8ea5c6;
  stroke-width: 2;
}
.workspace :deep(.vue-flow__edge-textbg) {
  fill: var(--sheet);
}
.workspace :deep(.vue-flow__edge-text) {
  fill: var(--hint);
  font-size: 12px;
}
.starter {
  position: absolute;
  left: 50%;
  top: calc(50% + 4px);
  transform: translateX(-50%);
  display: grid;
  gap: 7px;
  text-align: center;
  font-size: 13px;
  color: var(--hint);
  width: max-content;
}
.starter b {
  font-size: 16px;
  color: var(--ink);
}
.starter .q-btn {
  justify-self: center;
}
.dock {
  position: absolute;
  bottom: 18px;
  left: 18px;
  gap: 4px;
  background: var(--sheet);
  padding: 5px;
  border: 1px solid var(--stroke);
  border-radius: 12px;
  box-shadow: 0 4px 16px #16365710;
  font-size: 12px;
}
.dock span {
  width: 40px;
  text-align: center;
}
</style>
