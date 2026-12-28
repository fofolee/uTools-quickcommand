<template>
  <section
    class="field"
    tabindex="0"
    ref="area"
    @keydown="keypress"
    @dragover.prevent
    @drop.prevent="drop"
  >
    <VueFlow
      :nodes="nodes"
      :edges="edges"
      :delete-key-code="null"
      :min-zoom="0.08"
      :max-zoom="1.8"
      :edges-updatable="false"
      @node-click="choose($event.node.id)"
      @pane-click="choose(null)"
      @node-drag-stop="move"
      @connect="wire"
    >
      <template #node-block="{ id }">
        <article
          v-if="entries.has(id)"
          :class="{ active: selected === id, muted: item(id).disabled }"
        >
          <Handle type="target" :position="Position.Left" />
          <div class="line">
            <i :style="{ background: color(item(id)) }"
              ><q-icon :name="icons[item(id).kind] || 'bolt'" size="18px" /></i
            ><strong class="ellipsis">{{ item(id).label }}</strong
            ><q-space /><small>{{
              item(id).disabled
                ? "停用"
                : String(entries.get(id).i + 1).padStart(2, "0")
            }}</small>
          </div>
          <p v-if="subtitle(item(id))" class="ellipsis">
            {{ subtitle(item(id)) }}
          </p>
          <button
            v-for="s in item(id).sections"
            class="lane nodrag line"
            :key="s.id"
            @click.stop="$emit('enter', item(id), s)"
          >
            <q-icon
              :name="
                item(id).kind === 'repeat'
                  ? 'repeat'
                  : 'subdirectory_arrow_right'
              "
            />{{ s.label }}<q-space /><small>{{ s.nodes.length }} 步</small
            ><q-icon name="chevron_right" />
          </button>
          <div class="out ellipsis" v-if="item(id).output">
            <q-icon name="output" /> {{ item(id).output.label }}
          </div>
          <button
            class="nodrag remove"
            aria-label="删除节点"
            @click.stop="$emit('delete', id)"
          >
            <q-icon name="delete_outline" size="16px" />
          </button>
          <Handle type="source" :position="Position.Right" />
          <button
            class="nodrag insert"
            aria-label="在此插入"
            @click.stop="$emit('add', id)"
          >
            <q-icon name="add" />
          </button>
        </article>
      </template>
      <template #node-start>
        <article class="start">
          <div class="line">
            <i style="background: #139c80"
              ><q-icon name="play_arrow" size="20px" /></i
            ><strong>{{ title }}</strong>
          </div>
          <small>{{
            list.length ? list.length + " 个节点" : "点击加号选择操作"
          }}</small>
          <Handle type="source" :position="Position.Right" />
          <button
            class="nodrag insert"
            aria-label="从这里添加"
            @click.stop="$emit('add', 'start')"
          >
            <q-icon name="add" />
          </button>
        </article>
      </template>
    </VueFlow>
    <div v-if="!list.length" class="welcome">
      <b>{{ nested ? "添加内部步骤" : "搭建你的第一个流程" }}</b
      ><small>点击左侧节点，或拖入画布</small>
      <button v-if="!nested" class="jump" @click="$emit('demo')">
        <q-icon name="route" /> 试用循环与条件分支
      </button>
    </div>
    <div class="dock line">
      <button aria-label="缩小" @click="zoomOut()">
        <q-icon name="remove" /></button
      >{{ Math.round(viewport.zoom * 100) }}%<button
        aria-label="放大"
        @click="zoomIn()"
      >
        <q-icon name="add" /></button
      ><button @click="center(true)">全览</button
      ><button
        @click="
          $emit('arrange');
          center(true);
        "
      >
        整理画布
      </button>
    </div>
  </section>
</template>
<script setup>
import { lookup } from "../catalog";
import { computed, ref, watch, onMounted, onBeforeUnmount } from "vue";
import {
  VueFlow,
  Handle,
  Position,
  MarkerType,
  useVueFlow,
} from "@vue-flow/core";
import "@vue-flow/core/dist/style.css";
const props = defineProps({
  title: String,
  list: Array,
  selected: String,
  nested: Boolean,
});
const emit = defineEmits([
  "choose",
  "delete",
  "add",
  "demo",
  "enter",
  "position",
  "wire",
  "arrange",
  "drop",
]);
const area = ref(),
  { viewport, setCenter, zoomIn, zoomOut, project } = useVueFlow();
const icons = {
  repeat: "repeat",
  branch: "call_split",
  switch: "alt_route",
  guard: "shield",
  return: "keyboard_return",
  log: "chat_bubble_outline",
  set: "data_object",
  code: "code",
  call: "functions",
  extension: "extension",
  break: "stop",
  continue: "skip_next",
};
const color = (n) =>
  n.sections
    ? "#8158df"
    : { log: "#d98621", set: "#059e98", code: "#4d5c74", call: "#c55292" }[
        n.kind
      ] || "#3975ee";
const entries = computed(
  () => new Map(props.list.map((n, i) => [n.id, { n, i }]))
);
const item = (k) => entries.value.get(k).n;
const nodes = computed(() => [
  { id: "start", type: "start", position: { x: 0, y: 0 }, draggable: false },
  ...props.list.map((n, i) => ({
    id: n.id,
    type: "block",
    position: { ...(n.position || { x: 252 + 324 * i, y: 0 }) },
  })),
]);
const edges = computed(() =>
  props.list.map((n, i) => ({
    id: "e" + n.id,
    source: i ? props.list[i - 1].id : "start",
    target: n.id,
    markerEnd: { type: MarkerType.ArrowClosed, color: "#90a4c4" },
    style: { stroke: "#90a4c4", strokeWidth: 2 },
  }))
);
function subtitle(n) {
  if (n.note) return n.note;
  if (n.kind === "repeat")
    return {
      count:
        "执行 " + (n.count.type === "literal" ? n.count.value : "指定") + " 次",
      array: "逐项遍历列表",
      object: "逐项遍历对象",
      while: "按条件执行",
      range: "按区间执行",
    }[n.mode];
  if (n.sections) return "";
  if (n.kind === "task") {
    const op = lookup(n.definition || n.op)?.subCommands?.find(
      (s) => s.value === n.op
    );
    if (op) return op.label;
  }
  if (n.input?.type === "reference") return "来自上游输出";
  if (n.kind === "task" && n.op.endsWith("mouseClick"))
    return (
      n.inputs[0]?.value +
      " · " +
      ["x", "y"].map((k) => n.inputs[1]?.value?.[k]?.value ?? "—").join(", ")
    );
  return String(n.input?.value ?? n.script ?? n.op ?? "点击设置");
}
function wire({ source, target }) {
  if (source && target && source !== target) emit("wire", source, target);
}
function move({ nodes }) {
  emit(
    "position",
    nodes.map((n) => [n.id, { ...n.position }])
  );
}
function choose(id) {
  area.value.focus({ preventScroll: true });
  emit("choose", id === "start" ? null : id);
}
function keypress(e) {
  if (e.target.closest("input,button,textarea,select,[contenteditable=true]"))
    return;
  if (e.key === "Escape") choose(null);
  if (props.selected && !e.repeat && ["Delete", "Backspace"].includes(e.key)) {
    e.preventDefault();
    emit("delete", props.selected);
  }
}
function drop(e) {
  const key = e.dataTransfer.getData("blueprint");
  if (key) {
    const r = area.value.getBoundingClientRect(),
      p = project({ x: e.clientX - r.left, y: e.clientY - r.top });
    emit("drop", key, { x: p.x - 120, y: p.y - 50 });
  }
}
let observer, frame;
function center(overview = false) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (!area.value) return;
    const positions = nodes.value.map((n) => n.position);
    const x = Math.min(...positions.map((p) => p.x)),
      y = Math.min(...positions.map((p) => p.y));
    const w = Math.max(...positions.map((p) => p.x)) - x + 242,
      h =
        Math.max(...positions.map((p) => p.y)) -
        y +
        Math.max(
          130,
          ...props.list.map((n) => 100 + 40 * (n.sections?.length || 0))
        );
    const zoom = Math.min(
      1,
      (area.value.clientWidth - 112) / w,
      (area.value.clientHeight - 120) / h
    );
    const focus = nodes.value.find((n) => n.id === props.selected);
    if (!props.list.length) setCenter(86, 125, { zoom: 1 });
    else if (!overview && focus && zoom < 0.82)
      setCenter(focus.position.x + 110, focus.position.y + 65, { zoom: 0.95 });
    else setCenter(x + w / 2, y + h / 2, { zoom: Math.max(0.08, zoom) });
  });
}
watch(
  () => [props.list, props.list.length, props.selected],
  () => center()
);
onMounted(() => {
  observer = new ResizeObserver(() => center());
  observer.observe(area.value);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  cancelAnimationFrame(frame);
});
</script>
<style scoped>
.field {
  position: relative;
  flex: 1;
  min-width: 0;
  outline: none;
  background-color: var(--ground);
  background-image: radial-gradient(var(--dot) 1px, transparent 1px);
  background-size: 20px 20px;
}
article {
  position: relative;
  width: 242px;
  background: var(--paper);
  padding: 13px;
  border: 1px solid var(--edge);
  border-radius: 15px;
  box-shadow: 0 3px 10px #162c4f0d, 0 2px 3px #162c4f08;
}
article:hover,
.active {
  border-color: var(--blue);
  box-shadow: 0 0 0 3px #3679fa24;
}
.start {
  width: 168px;
}
.start small {
  display: block;
  margin-top: 9px;
}
article i:not(.q-icon) {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  color: white;
  flex: none;
}
article p,
.lane {
  margin: 9px 0 0;
  padding: 7px 9px;
  background: var(--soft);
  border-radius: 7px;
  color: var(--sub);
  font-size: 12px;
}
article .lane {
  width: 100%;
  color: var(--ink);
  background: var(--soft);
}
article .lane:hover {
  background: var(--wash);
  color: var(--blue);
}
.out {
  margin-top: 10px;
  border-top: 1px solid var(--edge);
  padding-top: 8px;
  color: var(--blue);
  font-size: 12px;
}
.muted {
  opacity: 0.5;
}
article .remove,
article .insert {
  position: absolute;
  background: var(--paper);
  border: 1px solid var(--edge);
  padding: 3px 5px;
  border-radius: 7px;
  box-shadow: 0 1px 4px #17355512;
}
article .remove {
  right: 10px;
  top: -15px;
  color: #d64256;
  visibility: hidden;
}
article:hover .remove,
.active .remove {
  visibility: visible;
}
article .insert {
  right: -53px;
  top: calc(50% - 14px);
  color: var(--blue);
}
article :deep(.vue-flow__handle) {
  background: var(--paper);
  border: 2px solid #90a4c4;
  width: 12px;
  height: 12px;
  border-radius: 50%;
}
article :deep(.vue-flow__handle-right) {
  background: var(--blue);
  border-color: var(--paper);
}
.welcome {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translateX(-50%);
  text-align: center;
  display: grid;
  gap: 10px;
  width: max-content;
}
.welcome b {
  font-size: 16px;
}
.dock {
  position: absolute;
  bottom: 18px;
  left: 18px;
  border: 1px solid var(--edge);
  border-radius: 12px;
  background: var(--paper);
  padding: 4px;
  box-shadow: 0 3px 14px #16365710;
  font-size: 12px;
}
</style>
