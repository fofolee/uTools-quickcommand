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
            ><NodeName
              :n="item(id)"
              @select="choose(id)"
              @rename="rename(id, $event)"
            /><small>{{
              item(id).disabled
                ? "停用"
                : String(entries.get(id).i + 1).padStart(2, "0")
            }}</small>
          </div>
          <p v-if="subtitle(item(id))" class="ellipsis">
            {{ subtitle(item(id)) }}
          </p>
          <button
            v-if="item(id).kind === 'repeat'"
            class="lane nodrag line"
            @click.stop="action(id, 'fold')"
          >
            <q-icon :name="item(id).folded ? 'unfold_more' : 'unfold_less'" />{{
              item(id).folded ? "展开" : "折叠"
            }}循环体 · {{ item(id).sections[0].nodes.length }} 步
          </button>
          <div class="out ellipsis" v-if="item(id).output">
            <q-icon name="output" /> {{ item(id).output.label }}
          </div>
          <Actions class="tools" :n="item(id)" @action="action(id, $event)" />
          <Handle type="source" :position="Position.Right" />
          <button
            class="nodrag insert"
            aria-label="在此插入"
            @click.stop="add(id)"
          >
            <q-icon name="add" />
          </button>
        </article>
      </template>
      <template #node-lane="{ id, data }">
        <Handle type="target" :connectable="false" :position="Position.Left" />
        <button
          :class="[
            'lane-pill',
            'nodrag',
            data.role,
            { chosen: activeGroup === id },
          ]"
          :title="'在' + data.label + '中添加步骤'"
          @click.stop="emit('add', 'start', data.path)"
        >
          <q-icon
            :name="
              data.role === 'catch'
                ? 'warning_amber'
                : 'subdirectory_arrow_right'
            "
          />{{ data.label }}<q-icon name="add" />
        </button>
        <Handle type="source" :connectable="false" :position="Position.Right" />
      </template>
      <template #node-join="{ data }">
        <Handle type="target" :connectable="false" :position="Position.Left" />
        <button
          class="join nodrag"
          title="汇合后添加步骤"
          @click.stop="emit('add', data.owner, data.path)"
        >
          <q-icon name="add" />
        </button>
        <Handle type="source" :connectable="false" :position="Position.Right" />
      </template>
      <template #node-frame="{ data }"
        ><div
          class="loop-frame"
          :style="{ width: data.width + 'px', height: data.height + 'px' }"
      /></template>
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
            @click.stop="add('start')"
          >
            <q-icon name="add" />
          </button>
        </article>
      </template>
    </VueFlow>
    <div v-if="!list.length" class="welcome">
      <b>搭建你的第一个流程</b><small>点击左侧节点，或拖入画布</small>
      <button class="jump" @click="$emit('demo')">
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
      ><button @click="center(true)"><q-icon name="fit_screen" /> 全览</button
      ><button
        @click="
          $emit('arrange');
          center(true);
        "
      >
        <q-icon name="account_tree" /> 整理画布
      </button>
    </div>
  </section>
</template>
<script setup>
import Actions from "./Actions.vue";
import NodeName from "./NodeName.vue";
import { layout } from "../core/layout";

import { lookup } from "../catalog";
import { computed, ref, watch, onMounted, onBeforeUnmount } from "vue";
import { VueFlow, Handle, Position, useVueFlow } from "@vue-flow/core";
import "@vue-flow/core/dist/style.css";
const props = defineProps({
  title: String,
  list: Array,
  selected: String,
  activeGroup: String,
});
const emit = defineEmits([
  "choose",
  "delete",
  "add",
  "demo",
  "action",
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
      ] || "var(--accent)";
const graph = computed(() => layout(props.list)),
  entries = computed(() => graph.value.entries),
  nodes = computed(() => graph.value.nodes),
  edges = computed(() => graph.value.edges);
const item = (id) => entries.value.get(id).n;
function rename(id, name) {
  item(id).label = name;
}
function add(id) {
  emit("add", id, entries.value.get(id)?.path || []);
}
function action(id, key) {
  choose(id);
  emit("action", key);
}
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
  if (n.kind === "branch") {
    const t = n.sections[0].test;
    const describe = (v) =>
      v?.type === "reference" ? "上游值" : String(v?.value ?? "");
    return t
      ? [
          describe(t.left),
          { truthy: "为真", falsy: "为假" }[t.operator] || t.operator,
          ...(["truthy", "falsy"].includes(t.operator)
            ? []
            : [describe(t.right)]),
        ].join(" ")
      : "";
  }
  if (n.sections) return n.sections.map((s) => s.label).join(" / ");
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
  const to = entries.value.get(target),
    from = entries.value.get(source);
  if (!to || source === target) return;
  if (
    source === "start"
      ? to.path.length
      : !from || from.path.at(-1)?.section !== to.path.at(-1)?.section
  )
    return;
  choose(target);
  emit("wire", source, target);
}
function move({ nodes: changed }) {
  const pairs = [];
  for (const n of changed) {
    const base = nodes.value.find((x) => x.id === n.id);
    if (!base?.draggable) continue;
    const prev = item(n.id).offset || { x: 0, y: 0 };
    const dx = n.position.x - base.position.x,
      dy = n.position.y - base.position.y;
    if (dx || dy) pairs.push([n.id, { x: prev.x + dx, y: prev.y + dy }]);
  }
  if (pairs.length) emit("position", pairs);
}
function choose(id) {
  area.value.focus({ preventScroll: true });
  emit("choose", id === "start" ? null : id, entries.value.get(id)?.path || []);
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
let overview = false;
function center(showAll = overview) {
  overview = showAll;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (!area.value) return;
    const positions = nodes.value.flatMap((n) =>
      n.type === "frame"
        ? [
            n.position,
            { x: n.position.x + n.data.width, y: n.position.y + n.data.height },
          ]
        : [n.position]
    );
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
    const focus =
      nodes.value.find((n) => n.id === props.selected) ||
      nodes.value.find((n) => n.id === props.activeGroup);
    if (!props.list.length) setCenter(86, 80, { zoom: 1 });
    else if (!overview && focus && zoom < 0.82)
      setCenter(focus.position.x + 110, focus.position.y + 65, { zoom: 0.95 });
    else if (!overview && zoom < 0.6)
      setCenter(x + area.value.clientWidth * 0.64, y + h / 2, { zoom: 0.74 });
    else setCenter(x + w / 2, y + h / 2, { zoom: Math.max(0.08, zoom) });
  });
}
watch(
  [
    () => props.list,
    () => nodes.value.length,
    () => props.selected,
    () => props.activeGroup,
  ],
  ([list, , selected], [previous]) =>
    center(list === previous && (!selected || overview))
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
article .tools,
article .insert {
  position: absolute;
  background: var(--paper);
  border: 1px solid var(--edge);
  padding: 3px 5px;
  border-radius: 7px;
  box-shadow: 0 1px 4px #17355512;
}
article .tools {
  right: 2px;
  top: -33px;
  display: none;
  padding: 2px;
}
article:hover .tools,
.active .tools {
  display: flex;
}
.loop-frame {
  border: 1.5px dashed var(--wire);
  background: color-mix(in srgb, var(--blue) 5%, transparent);
  border-radius: 26px;
  pointer-events: none;
}
.lane-pill,
.join {
  border: 1px solid var(--wire);
  background: var(--paper);
  color: var(--blue);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-weight: 600;
  height: 38px;
  min-width: 124px;
  border-radius: 20px;
}
.lane-pill.catch {
  color: #c66329;
}
.lane-pill.chosen {
  background: var(--wash);
  border-color: var(--blue);
}
.join {
  width: 30px;
  height: 30px;
  padding: 0;
  min-width: 0;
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
