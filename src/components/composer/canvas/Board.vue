<template>
  <section
    class="field"
    :class="{ vertical, dense }"
    tabindex="0"
    ref="area"
    @keydown="keypress"
    @dragover.prevent
    @drop.prevent="drop"
  >
    <VueFlow
      :key="String(vertical) + ':' + dense + ':' + capacity"
      :nodes="nodes"
      :edges="edges"
      :delete-key-code="null"
      :min-zoom="0.08"
      :max-zoom="1.8"
      :edges-updatable="false"
      @pane-ready="center(!dense && view.auto)"
      @move-end="onMoveEnd"
      @node-click="choose($event.node.id)"
      @pane-click="choose(null)"
      @node-drag-stop="move"
      @connect="wire"
    >
      <template #node-block="{ id, data }">
        <article
          v-if="entries.has(id)"
          :class="{
            active: selected === id,
            muted: item(id).disabled,
            executing: currentStep === id,
          }"
          :aria-busy="currentStep === id"
        >
          <Handle
            type="target"
            :position="data.inlet || (vertical ? Position.Top : Position.Left)"
          />
          <div class="line">
            <i :style="{ background: color(item(id)) }"
              ><q-icon :name="nodeIcon(item(id))" size="18px" /></i
            ><NodeName
              :n="item(id)"
              @select="choose(id)"
              @rename="rename(id, $event)"
            />
            <span v-if="currentStep === id" class="running-label">
              <q-spinner size="14px" /> 执行中
            </span>
            <q-icon
              v-else-if="records.has(id)"
              :key="records.get(id).count"
              class="visited"
              name="timeline"
              color="primary"
              ><q-tooltip :delay="500"
                >上次运行已进入 · 查看调试</q-tooltip
              ></q-icon
            >
            <small v-if="currentStep !== id">{{
              item(id).disabled
                ? "停用"
                : String(entries.get(id).i + 1).padStart(2, "0")
            }}</small>
          </div>
          <p v-if="subtitle(item(id))" class="ellipsis">
            {{ subtitle(item(id)) }}
            <q-tooltip :delay="500">{{ subtitle(item(id)) }}</q-tooltip>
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
            <q-icon :name="outputIcon(item(id))" />
            {{
              item(id).wait === "callback" ? "后台回调" : item(id).output.label
            }}
            <span v-if="item(id).fields?.length">
              · {{ item(id).fields.length }} 个字段</span
            >
          </div>
          <Actions class="tools" :n="item(id)" @action="action(id, $event)" />
          <Handle
            type="source"
            :position="
              data.outlet || (vertical ? Position.Bottom : Position.Right)
            "
          />
          <button
            class="nodrag insert"
            :data-side="data.outlet || (vertical ? 'bottom' : 'right')"
            aria-label="在此插入"
            @click.stop="add(id, $event)"
          >
            <q-icon name="add" />
            <q-tooltip :delay="350">在此插入节点</q-tooltip>
          </button>
        </article>
      </template>
      <template #node-lane="{ id, data }">
        <Handle
          type="target"
          :connectable="false"
          :position="data.inlet || (vertical ? Position.Top : Position.Left)"
        />
        <button
          :class="[
            'lane-pill',
            'nodrag',
            data.role,
            {
              chosen: activeGroup === id,
              traversed: lanes.has(id),
              executing: currentLanes.has(id),
            },
          ]"
          @click.stop="emit('add', 'start', data.path, $event.currentTarget)"
        >
          <q-icon
            :name="
              data.role === 'catch'
                ? 'warning_amber'
                : 'subdirectory_arrow_right'
            "
          />{{ data.label }}<q-icon name="add" />
          <q-tooltip :delay="350">{{
            "在" + data.label + "中添加步骤"
          }}</q-tooltip>
        </button>
        <Handle
          type="source"
          :connectable="false"
          :position="
            data.outlet || (vertical ? Position.Bottom : Position.Right)
          "
        />
      </template>
      <template #node-join="{ data }">
        <Handle
          type="target"
          :connectable="false"
          :position="data.inlet || (vertical ? Position.Top : Position.Left)"
        />
        <button
          class="join nodrag"
          aria-label="汇合后添加步骤"
          @click.stop="emit('add', data.owner, data.path, $event.currentTarget)"
        >
          <q-icon name="add" />
          <q-tooltip :delay="350">汇合后添加步骤</q-tooltip>
        </button>
        <Handle
          type="source"
          :connectable="false"
          :position="
            data.outlet || (vertical ? Position.Bottom : Position.Right)
          "
        />
      </template>
      <template #node-frame="{ data }"
        ><div
          class="loop-frame"
          :style="{ width: data.width + 'px', height: data.height + 'px' }"
      /></template>
      <template #node-start="{ data }">
        <article class="start">
          <div class="line">
            <i style="background: #139c80"
              ><q-icon name="play_arrow" size="20px" /></i
            ><strong>{{ title }}</strong>
          </div>
          <small>{{
            list.length ? list.length + " 个节点" : "点击加号选择操作"
          }}</small>
          <Handle
            type="source"
            :position="
              data.outlet || (vertical ? Position.Bottom : Position.Right)
            "
          />
          <button
            class="nodrag insert"
            :data-side="data.outlet || (vertical ? 'bottom' : 'right')"
            aria-label="从这里添加"
            @click.stop="add('start', $event)"
          >
            <q-icon name="add" />
            <q-tooltip :delay="350">选择第一个节点</q-tooltip>
          </button>
        </article>
      </template>
    </VueFlow>
    <div v-if="!list.length" ref="welcome" class="welcome">
      <b>从左侧添加节点，或试用案例</b>
      <div class="examples">
        <section v-for="group in examples" :key="group.label">
          <small>{{ group.label }}</small>
          <button
            v-for="item in group.items"
            :key="item.label"
            :aria-label="'试用' + item.label"
            @click="$emit('demo', item)"
          >
            <q-icon :name="item.icon" size="19px" />
            <span
              >{{ item.label }}<small>{{ item.hint }}</small></span
            >
            <q-tooltip :delay="350">{{ item.hint }}</q-tooltip>
          </button>
        </section>
      </div>
    </div>
    <div class="dock line">
      <div class="line group" role="group" aria-label="缩放">
        <button aria-label="缩小" @click="manualZoom(1 / 1.2)">
          <q-icon name="remove" />
        </button>
        <span>{{ Math.round(viewport.zoom * 100) }}%</span>
        <button aria-label="放大" @click="manualZoom(1.2)">
          <q-icon name="add" />
        </button>
        <button @click="actualSize" aria-label="缩放到 100%">
          <q-icon name="center_focus_strong" />100%
          <q-tooltip :delay="350">恢复原始比例</q-tooltip>
        </button>
        <button @click="overview"><q-icon name="fit_screen" /> 全览</button>
      </div>
      <div class="line group" role="group" aria-label="布局">
        <button
          :aria-pressed="dense"
          :class="{ on: dense }"
          @click="dense = !dense"
        >
          <q-icon name="density_small" /> 紧凑
          <q-tooltip :delay="450">切换紧凑视图，保留原布局</q-tooltip>
        </button>
        <button @click="$emit('direction')" :aria-pressed="vertical">
          <q-icon :name="vertical ? 'east' : 'south'" />{{
            vertical ? "横版" : "竖版"
          }}
          <q-tooltip :delay="350">{{
            vertical ? "切换为横版布局" : "切换为竖版布局"
          }}</q-tooltip>
        </button>
      </div>
      <button
        role="checkbox"
        :aria-checked="view.auto"
        :class="{ on: view.auto }"
        @click="view.auto = !view.auto"
      >
        <q-icon :name="view.auto ? 'check_box' : 'check_box_outline_blank'" />
        自动整理
        <q-tooltip>随画布宽度自动排布，取消后恢复手动位置</q-tooltip>
      </button>
    </div>
  </section>
</template>
<script setup>
import { view } from "js/composer/canvas/viewPreferences";
import Actions from "./Actions.vue";
import { examples } from "js/composer/examples";
import NodeName from "./NodeName.vue";
import { walk } from "js/composer/core/document";
import { layout, denseSize } from "js/composer/core/layout";

import {
  useNodePreview,
  nodeIcon,
  color,
  outputIcon,
} from "js/composer/canvas/nodePreview";
import { inject, computed, ref, watch, onMounted, onBeforeUnmount } from "vue";
import { VueFlow, Handle, Position, useVueFlow } from "@vue-flow/core";
import "@vue-flow/core/dist/style.css";
const { records, lanes, running } = inject("trace");
const props = defineProps({
  title: String,
  flowId: String,
  vertical: Boolean,
  list: Array,
  selected: String,
  activeGroup: String,
});
const emit = defineEmits([
  "direction",
  "choose",
  "delete",
  "add",
  "demo",
  "action",
  "position",
  "wire",
  "drop",
]);
const welcome = ref();
const area = ref(),
  { viewport, dimensions, setCenter, zoomTo, project } = useVueFlow();
const dense = computed({
  get: () => view.dense,
  set: (value) => {
    view.dense = value;
  },
});
function manualZoom(factor) {
  view.zoom = Math.max(0.08, Math.min(1.8, viewport.value.zoom * factor));
  zoomTo(view.zoom);
}
function onMoveEnd({ event, flowTransform }) {
  if (
    event?.sourceEvent &&
    ["wheel", "touchend", "dblclick"].includes(event.sourceEvent.type)
  )
    view.zoom = flowTransform.zoom;
}
function overview() {
  view.zoom = null;
  center(true, 0.08);
}
const arrangeMinZoom = 0.7;
const capacity = computed(() => {
  if (!dense.value && !view.auto) return 0;
  const { width, height } = dimensions.value;
  const w = Math.max(1, width - (dense.value ? 32 : 112));
  const h = Math.max(1, height - (dense.value ? 100 : 120));
  const dx = dense.value ? denseSize.dx : props.vertical ? 322 : 316;
  const dy = dense.value ? denseSize.dy : props.vertical ? 256 : 188;
  const boxW = dense.value ? denseSize.width : 242;
  const boxH = dense.value ? denseSize.height : 130;
  const count = props.list.length + 1;
  // 在可读范围内试排，优先保留较大字号。整屏放不下时沿主轴排满再折返。
  const max = Math.max(
    2,
    props.vertical
      ? Math.floor((h / arrangeMinZoom - boxH) / dy) + 1
      : Math.floor((w / arrangeMinZoom - boxW) / dx) + 1
  );
  let best = max,
    zoom = arrangeMinZoom;
  for (let n = max; n >= 2; n--) {
    const lines = Math.ceil(count / n);
    const columns = props.vertical ? lines : n;
    const rows = props.vertical ? n : lines;
    const scale = Math.min(
      1,
      w / ((columns - 1) * dx + boxW),
      h / ((rows - 1) * dy + boxH)
    );
    if (scale > zoom) {
      zoom = scale;
      best = n;
    }
  }
  return best;
});
const graph = computed(() =>
    layout(props.list, props.vertical, capacity.value, dense.value, view.auto)
  ),
  entries = computed(() => graph.value.entries),
  nodes = computed(() => graph.value.nodes),
  edges = computed(() => graph.value.edges);
const currentStep = computed(() => {
  const step = running.value;
  if (!step) return null;
  const id =
    step.flow === props.flowId
      ? step.id
      : step.callers.find((c) => c.flow === props.flowId)?.id;
  if (!id || entries.value.has(id)) return id;
  // When a loop is folded, indicate activity on its visible container.
  for (const { n } of entries.value.values())
    if (
      n.folded &&
      n.sections?.some((s) =>
        [...walk(s.nodes)].some((child) => child.id === id)
      )
    )
      return n.id;
  return null;
});
const currentLanes = computed(() => {
  const path = entries.value.get(currentStep.value)?.path || [];
  return new Set([...path.map((p) => p.section), running.value?.section]);
});
const item = (id) => entries.value.get(id).n;
function rename(id, name) {
  item(id).label = name;
}
function add(id, event) {
  emit("add", id, entries.value.get(id)?.path || [], event.currentTarget);
}
function action(id, key) {
  choose(id);
  emit("action", key);
}
const { subtitle } = useNodePreview(() => props.list);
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
    const prev = (props.vertical
      ? item(n.id).verticalOffset
      : item(n.id).offset) || { x: 0, y: 0 };
    let dx = n.position.x - base.position.x,
      dy = n.position.y - base.position.y;
    if (base.data.reversed) {
      if (props.vertical) dy = -dy;
      else dx = -dx;
    }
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
  const key = e.dataTransfer.getData("application/x-quickcommand-action");
  if (key) {
    const r = area.value.getBoundingClientRect(),
      p = project({ x: e.clientX - r.left, y: e.clientY - r.top });
    emit(
      "drop",
      key,
      dense.value || view.auto ? undefined : { x: p.x - 120, y: p.y - 50 }
    );
  }
}
function actualSize() {
  view.zoom = 1;
  const focus = nodes.value.find(
    (n) => n.id === props.selected && n.type === "block"
  );
  if (focus)
    setCenter(
      focus.position.x + (dense.value ? denseSize.width / 2 : 121),
      focus.position.y + (dense.value ? denseSize.height / 2 : 65),
      { zoom: 1 }
    );
  else zoomTo(1);
}
let frame;
function center(overview = false, minZoom = view.auto ? arrangeMinZoom : 0.08) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (!area.value) return;
    if (dense.value && !props.list.length) {
      const top = (welcome.value?.offsetTop ?? 110) - 60;
      setCenter(
        props.vertical ? 0 : denseSize.width / 2,
        area.value.clientHeight / 2 -
          top +
          (props.vertical ? denseSize.height / 2 : 0),
        { zoom: view.zoom ?? 1 }
      );
      return;
    }
    if (dense.value) {
      const { width, height } = denseSize;
      const positions = nodes.value.map((n) => ({
        ...n.position,
        w: n.data.width || width,
        h: n.data.height || height,
      }));
      const x = Math.min(...positions.map((n) => n.x)),
        y = Math.min(...positions.map((n) => n.y));
      const w = Math.max(...positions.map((n) => n.x + n.w)) - x,
        h = Math.max(...positions.map((n) => n.y + n.h)) - y;
      const zoom =
        view.zoom ??
        Math.max(
          overview ? minZoom : 0.9,
          Math.min(
            1,
            (area.value.clientWidth - 32) / w,
            (area.value.clientHeight - 100) / h
          )
        );
      const focus = nodes.value.find((n) => n.id === props.selected);
      const left =
        w * zoom > area.value.clientWidth &&
        (!overview || minZoom === arrangeMinZoom)
          ? focus
            ? focus.position.x + width / 2
            : x + area.value.clientWidth / zoom / 2 - 16
          : x + w / 2;
      const top =
        h * zoom > area.value.clientHeight - 80 &&
        (!overview || minZoom === arrangeMinZoom)
          ? focus
            ? focus.position.y + height / 2
            : y + area.value.clientHeight / zoom / 2 - 28
          : y + h / 2 + 28 / zoom;
      setCenter(left, top, { zoom });
      return;
    }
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
    if (!props.list.length) {
      const offset = Math.min(180, area.value.clientHeight / 2 - 56);
      setCenter(props.vertical ? 0 : 86, offset + (props.vertical ? 44 : 0), {
        zoom: view.zoom ?? 1,
      });
    } else if (!view.zoom && !overview && focus && zoom < 0.82)
      setCenter(focus.position.x + 110, focus.position.y + 65, { zoom: 0.95 });
    else if (!view.zoom && !props.vertical && !overview && zoom < 0.6)
      setCenter(x + area.value.clientWidth * 0.64, y + h / 2, { zoom: 0.74 });
    else {
      const scale = view.zoom ?? Math.max(minZoom, zoom);
      const left = Math.min(w / 2, (area.value.clientWidth / 2 - 24) / scale);
      const top = Math.min(h / 2, (area.value.clientHeight / 2 - 32) / scale);
      setCenter(x + left, y + top, { zoom: scale });
    }
  });
}
// Closing the inspector changes the available width, not the viewport.
watch([() => props.vertical, dense, () => view.auto, capacity], () =>
  center(!dense.value)
);
watch(
  [() => props.list, () => nodes.value.length, () => props.selected],
  ([list, count, id], [previous, oldCount]) => {
    if (list !== previous || !props.list.length || (!id && count !== oldCount))
      return center(
        !dense.value && !id && (list !== previous || count > oldCount)
      );
    if (!id || id === "start") return;
    const target = nodes.value.find((n) => n.id === id);
    if (!target) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!area.value) return;
      const { x, y, zoom } = viewport.value;
      const left = target.position.x * zoom + x,
        top = target.position.y * zoom + y;
      if (
        count !== oldCount ||
        left < 0 ||
        top < 30 ||
        left + (dense.value ? denseSize.width : 242) * zoom >
          area.value.clientWidth ||
        top + (dense.value ? denseSize.height : 160) * zoom >
          area.value.clientHeight - 55
      )
        setCenter(
          target.position.x + (dense.value ? denseSize.width / 2 : 121),
          target.position.y + (dense.value ? denseSize.height / 2 : 65),
          { zoom }
        );
    });
  }
);
watch(
  () => [dimensions.value.width, dimensions.value.height],
  () => {
    if (!props.list.length || dense.value || view.auto)
      center(!dense.value && view.auto);
  }
);
onMounted(() => center());
onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>
<style scoped>
.field {
  container-type: size;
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
@media (prefers-reduced-motion: no-preference) {
  .visited {
    animation: visited 650ms ease-out;
  }
  @keyframes visited {
    from {
      box-shadow: 0 0 0 6px var(--wash);
      transform: scale(1.35);
    }
    to {
      box-shadow: 0 0 0 0 transparent;
      transform: scale(1);
    }
  }
}
article.executing,
.lane-pill.executing {
  border-color: #e59018;
  box-shadow: 0 0 0 3px #e5901840, 0 4px 12px #e5901826;
}
.running-label {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 3px 6px;
  border-radius: 6px;
  background: #fff0cf;
  color: #894701;
  font-size: 12px;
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
.lane-pill.traversed:not(.executing) {
  background: var(--wash);
  color: var(--blue);
  border: 1px solid var(--blue);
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
.lane-pill,
.join,
article .insert,
article :deep(.vue-flow__handle) {
  pointer-events: auto;
}
article .insert {
  color: var(--blue);
}
article :deep(.vue-flow__handle) {
  background: var(--paper);
  border: 2px solid #90a4c4;
  width: 12px;
  height: 12px;
  border-radius: 50%;
}

article :deep(.vue-flow__handle-bottom),
article :deep(.vue-flow__handle-right) {
  background: var(--blue);
  border-color: var(--paper);
}
.welcome {
  position: absolute;
  inset: max(122px, calc(50% - 108px)) 12px 68px;
  overflow: auto;
  text-align: center;
  pointer-events: none;
}
.welcome b {
  font-size: 15px;
}
.examples {
  margin: 14px auto 0;
  max-width: 560px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
  gap: 16px;
  text-align: left;
  pointer-events: auto;
}
.examples section {
  display: grid;
  align-content: start;
  gap: 7px;
}
.examples button {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  text-align: left;
  background: var(--paper);
  border: 1px solid var(--edge);
  border-radius: 10px;
  font-weight: 600;
}
.examples button:hover,
.examples button:focus-visible {
  border-color: var(--blue);
  background: var(--wash);
}
.examples .q-icon {
  color: var(--blue);
}
.examples button small {
  display: block;
  margin-top: 3px;
  font-weight: 400;
}
@container (max-height: 490px) {
  .welcome {
    inset: 116px 12px 64px;
  }
  .examples {
    margin-top: 6px;
    gap: 8px;
  }
  .examples button {
    padding: 6px 10px;
  }
  .examples button small {
    display: none;
  }
}
.dock {
  white-space: nowrap;
  max-width: calc(100% - 36px);
  overflow-x: auto;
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

.dock .group {
  gap: 2px;
  flex: none;
  position: relative;
  padding-right: 7px;
}
.dock .group::after {
  content: "";
  position: absolute;
  right: 0;
  height: 18px;
  border-right: 1px solid var(--edge);
}
.dock .group span {
  width: 36px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.dock button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 7px 8px;
}
.dense article {
  width: 164px;
  height: 42px;
  padding: 8px 10px;
  border-radius: 10px;
  font-size: 14px;
}
.dense article .line {
  gap: 5px;
}
.dense article i:not(.q-icon) {
  width: 24px;
  height: 24px;
  border-radius: 7px;
}
.dense article :deep(.name button),
.dense article p,
.dense article .out,
.dense article small,
.dense article .lane {
  display: none;
}
.dense article:hover :deep(.name button) {
  display: flex;
}
.dense .start strong {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dense .welcome {
  inset: max(110px, calc(50% - 65px)) 12px 62px;
}
.dense .examples {
  max-width: 490px;
  gap: 10px;
  margin-top: 8px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.dense .examples section {
  gap: 4px;
}
.dense .examples button {
  padding: 6px 8px;
  font-size: 12px;
  gap: 6px;
}
.dense .examples button small {
  display: none;
}
article .insert {
  z-index: 3;
  display: grid;
  place-items: center;
  --distance: 53px;
  --half: 14px;
}
.dense article .insert {
  --distance: 29px;
  --half: 12px;
  width: 24px;
  height: 24px;
  padding: 0;
}
.field .insert[data-side="right"] {
  right: calc(-1 * var(--distance));
  top: calc(50% - var(--half));
}
.field .insert[data-side="left"] {
  left: calc(-1 * var(--distance));
  right: auto;
  top: calc(50% - var(--half));
}
.field .insert[data-side="top"] {
  right: calc(50% - var(--half));
  top: calc(-1 * var(--distance));
}
.field .insert[data-side="bottom"] {
  right: calc(50% - var(--half));
  top: calc(100% + var(--distance) - 2 * var(--half));
}
.dense .lane-pill {
  min-width: 0;
  width: 110px;
  padding: 2px 6px;
  height: 30px;
  overflow: hidden;
  gap: 2px;
}
.dense .running-label {
  font-size: 0;
  gap: 0;
  padding: 3px;
}
.dense .loop-frame {
  border-radius: 14px;
}
.dense article :deep(.vue-flow__handle) {
  width: 9px;
  height: 9px;
}
</style>
