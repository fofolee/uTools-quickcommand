<template>
  <div
    ref="area"
    class="board"
    :style="{
      backgroundPosition: pan.x + 'px ' + pan.y + 'px',
      backgroundSize: 20 * zoom + 'px ' + 20 * zoom + 'px',
    }"
    @pointerdown.left="start($event)"
    @pointermove="move"
    @pointerup="finish"
    @pointercancel="drag = null"
    @wheel.prevent="scale($event.deltaY < 0 ? 1.1 : 1 / 1.1, $event)"
    @dragover.prevent
    @drop.prevent="drop"
  >
    <div
      class="world"
      :style="{
        transform:
          'translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + zoom + ')',
      }"
    >
      <svg
        width="1"
        height="1"
        style="overflow: visible; position: absolute; pointer-events: none"
      >
        <path
          v-for="([a, b, bypass], i) in model.edges"
          :key="i"
          :d="curve(a, b, bypass)"
          :stroke-dasharray="bypass ? '5 4' : null"
        />
        <path
          v-if="drag?.wire"
          class="pending"
          :d="curve(drag.node, drag.to)"
        />
      </svg>
      <div
        v-for="n in model.nodes"
        :key="n.c.id"
        class="step"
        :class="{ active: selected === n.c.id, muted: n.c.disabled }"
        :style="{ left: n.x + 'px', top: n.y + 'px' }"
        @pointerdown.left.stop="start($event, n)"
      >
        <div class="port input" :data-index="n.i"></div>
        <q-icon
          :name="
            n.c.isControlFlow
              ? 'call_split'
              : n.c.value === 'injectJs'
              ? 'code'
              : n.c.value === 'quickcomposer.invoke'
              ? 'extension'
              : 'bolt'
          "
          class="badge"
          size="20px"
        />
        <div class="col ellipsis">
          <b>{{ n.c.commandType || n.c.label || n.c.value }}</b>
          <div class="ellipsis hint">
            {{ n.c.userComments || n.c.summary || n.c.code || "点击配置" }}
          </div>
        </div>
        <small>{{ n.i + 1 }}</small>
        <div
          class="port output"
          @pointerdown.left.stop="start($event, n, true)"
          title="拖到目标节点的输入端，将目标移至此步骤之后"
        ></div>
      </div>
    </div>
    <div v-if="!commands.length" class="absolute-center text-center empty">
      <q-icon name="account_tree" size="38px" color="primary" />
      <h6 class="q-my-sm">添加第一个步骤</h6>
      点击或拖入左侧操作，也可以从代码生成流程
    </div>
    <div class="tools row items-center" @pointerdown.stop>
      <q-btn flat dense icon="remove" @click="scale(1 / 1.2)" /><span
        >{{ Math.round(zoom * 100) }}%</span
      >
      <q-btn flat dense icon="add" @click="scale(1.2)" />
      <q-btn flat dense icon="fit_screen" @click="fit"
        ><q-tooltip>适应画布</q-tooltip></q-btn
      >
      <q-btn flat dense icon="auto_awesome_mosaic" @click="layout"
        ><q-tooltip>自动布局</q-tooltip></q-btn
      >
      <q-separator vertical inset class="q-mx-sm" />
      <span>{{ commands.length }} 步</span>
    </div>
    <div class="guide">拖动画布平移 · 滚轮缩放 · 连线调整顺序</div>
  </div>
</template>
<script setup>
import { ref, computed, nextTick, onMounted } from "vue";
import { graph, connect } from "js/composer/graph";
const props = defineProps({ commands: Array, selected: String });
const emit = defineEmits(["select", "insert", "change"]);
const area = ref(),
  zoom = ref(1),
  pan = ref({ x: 0, y: 0 }),
  drag = ref(null);
const model = computed(() => graph(props.commands));
onMounted(() => {
  if (props.commands.length && area.value.clientWidth) fit();
});
function curve(a, b, bypass) {
  const x = a.x + 202,
    y = a.y + 39,
    t = b.y + 39,
    d = Math.max(44, Math.abs(b.x - x) / 2);
  if (bypass) {
    const h = Math.min(a.y, b.y) - 26;
    return `M${x} ${y} C${x + 42} ${y} ${x + 18} ${h} ${x + 60} ${h} H${
      b.x - 60
    } Q${b.x - 30} ${h} ${b.x - 25} ${t - 18} T${b.x} ${t}`;
  }
  return (
    "M" +
    x +
    " " +
    y +
    " C" +
    (x + d) +
    " " +
    y +
    " " +
    (b.x - d) +
    " " +
    t +
    " " +
    b.x +
    " " +
    t
  );
}
function point(e) {
  const rect = area.value.getBoundingClientRect();
  return {
    x: e ? e.clientX - rect.left : rect.width / 2,
    y: e ? e.clientY - rect.top : rect.height / 2,
  };
}
function world(e) {
  const p = point(e);
  return {
    x: (p.x - pan.value.x) / zoom.value,
    y: (p.y - pan.value.y) / zoom.value,
  };
}
function scale(f, e) {
  const p = point(e),
    w = world(e);
  zoom.value = Math.max(0.12, Math.min(2, zoom.value * f));
  pan.value = { x: p.x - w.x * zoom.value, y: p.y - w.y * zoom.value };
}
function fit() {
  const ns = model.value.nodes;
  if (!ns.length) {
    pan.value = { x: 0, y: 0 };
    zoom.value = 1;
    return;
  }
  const xs = ns.map((n) => n.x),
    ys = ns.map((n) => n.y),
    x = Math.min(...xs),
    y = Math.min(...ys);
  const { clientWidth: w, clientHeight: h } = area.value;
  zoom.value = Math.max(
    0.12,
    Math.min(
      1,
      (w - 80) / (Math.max(...xs) - x + 202),
      (h - 130) / (Math.max(...ys) - y + 78)
    )
  );
  pan.value = { x: 40 - x * zoom.value, y: 64 - y * zoom.value };
}
function layout() {
  props.commands.forEach((c) => delete c.position);
  nextTick(fit);
}
function start(e, node, wire = false) {
  area.value.setPointerCapture(e.pointerId);
  drag.value = {
    node,
    wire,
    to: world(e),
    p: point(e),
    origin: node ? { x: node.x, y: node.y } : pan.value,
  };
}
function move(e) {
  const d = drag.value;
  if (!d) return;
  const p = point(e),
    dx = p.x - d.p.x,
    dy = p.y - d.p.y;
  if (d.wire) {
    const w = world(e);
    d.to = { x: w.x, y: w.y - 39 };
    return;
  }
  if (!d.moved && Math.hypot(dx, dy) < 4) return;
  d.moved = true;
  if (d.node)
    d.node.c.position = {
      x: d.origin.x + dx / zoom.value,
      y: d.origin.y + dy / zoom.value,
    };
  else pan.value = { x: d.origin.x + dx, y: d.origin.y + dy };
}
function finish(e) {
  const d = drag.value;
  drag.value = null;
  if (!d) return;
  if (d.wire) {
    const port = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("[data-index]");
    if (!port || !area.value.contains(port)) return;
    let from = d.node.i;
    if (d.node.c.chainId && d.node.c.isCollapsed)
      from = props.commands.findLastIndex(
        (c) => c.chainId === d.node.c.chainId
      );
    const next = connect(props.commands, from, Number(port.dataset.index));
    if (next !== props.commands) {
      emit("change", next);
      nextTick(fit);
    }
  } else if (!d.moved) emit("select", d.node?.c.id);
}
function drop(e) {
  const data = e.dataTransfer.getData("action");
  if (data) emit("insert", JSON.parse(data), world(e));
}
defineExpose({ fit, layout });
</script>
<style scoped>
.board {
  position: absolute;
  inset: 0;
  overflow: hidden;
  user-select: none;
  touch-action: none;
  cursor: grab;
  background-color: #f5f7fb;
  background-image: radial-gradient(#cad2e0 1px, transparent 1px);
  color: #243650;
  --paper: white;
}
.body--dark .board {
  background-color: #181c23;
  background-image: radial-gradient(#3a4350 1px, transparent 1px);
  color: #dde5f4;
  --paper: #262d38;
}
.world {
  transform-origin: 0 0;
}
path {
  fill: none;
  stroke: #849ab7;
  stroke-width: 2;
}
.pending {
  stroke: var(--q-primary);
  stroke-dasharray: 6;
}
.step,
.tools {
  display: flex;
  align-items: center;
  position: absolute;
  background: var(--paper);
  border: 1px solid #859bbc55;
  border-radius: 12px;
  box-shadow: 0 3px 10px #1639650d;
}
.step {
  width: 202px;
  height: 78px;
  padding: 12px 16px;
  gap: 10px;
  cursor: move;
}
.step:hover,
.active {
  border-color: var(--q-primary);
  box-shadow: 0 0 0 3px #3687eb22;
}
.muted {
  opacity: 0.55;
}
.badge {
  border-radius: 9px;
  background: #4088ff1c;
  color: var(--q-primary);
  padding: 7px;
}
.hint,
.guide,
small,
.empty {
  opacity: 0.68;
}
.hint {
  font-size: 12px;
  margin-top: 4px;
}
small {
  align-self: flex-start;
}
.port {
  cursor: crosshair;
  position: absolute;
  width: 14px;
  height: 14px;
  background: var(--paper);
  border: 2px solid #849ab7;
  border-radius: 50%;
  top: 31px;
}
.input {
  left: -8px;
}
.output {
  right: -8px;
  background: var(--q-primary);
  border-color: var(--paper);
}
.port:hover {
  transform: scale(1.4);
}
.tools {
  bottom: 16px;
  left: 16px;
  padding: 4px 10px;
  font-size: 12px;
  cursor: default;
  gap: 5px;
}
.guide {
  position: absolute;
  right: 18px;
  bottom: 28px;
  font-size: 12px;
  pointer-events: none;
}
@media (max-width: 970px) {
  .guide {
    display: none;
  }
}
</style>
