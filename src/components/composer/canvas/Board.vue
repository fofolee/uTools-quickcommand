<template>
  <section
    class="field"
    :class="{ vertical, dense: view.dense }"
    tabindex="0"
    ref="area"
    @keydown="keypress"
    @dragover.prevent
    @drop.prevent="drop"
  >
    <VueFlow
      :key="String(vertical) + ':' + view.dense + ':' + capacity"
      :nodes="nodes"
      :edges="edges"
      :delete-key-code="null"
      :min-zoom="0.08"
      :max-zoom="1.8"
      :edges-updatable="false"
      @pane-ready="center(view.auto)"
      @move-end="onMoveEnd"
      @node-click="$event.node.type === 'block' && choose($event.node.id)"
      @pane-click="choose(null)"
      @node-drag-stop="move"
      @connect="wire"
    >
      <template #edge-merge="edge">
        <BaseEdge
          :path="mergePath(edge)"
          :marker-end="edge.markerEnd"
          :style="edge.style"
        />
      </template>
      <template #node-block="{ id, data }">
        <article
          v-if="entries.has(id)"
          :class="{
            active: selected === id,
            folded: item(id).folded,
            muted: item(id).disabled,
            'platform-muted': unavailable(item(id).op || item(id).definition),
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
              ><q-icon :name="nodeIcon(item(id))" size="18px" /><q-tooltip>{{
                categoryPath(item(id))
              }}</q-tooltip></i
            ><NodeName
              :n="item(id)"
              @select="choose(id)"
              @rename="rename(id, $event)"
            />
            <EnvironmentStatus :target="item(id)" badge />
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
                : String(entries.get(id).order).padStart(2, "0")
            }}</small>
            <button
              v-if="data.exits.length"
              class="nodrag after-control"
              :aria-label="'在' + item(id).label + '后添加'"
              @click.stop="add(id, $event)"
            >
              <q-icon name="add" /><q-tooltip>在整个控制块之后添加</q-tooltip>
            </button>
          </div>
          <small class="path-label ellipsis" :title="categoryPath(item(id))">{{
            categoryPath(item(id))
          }}</small>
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
          <div v-if="data.exits.length" class="exits">
            <div class="exit" v-for="section in data.exits" :key="section.id">
              <button
                class="nodrag branch"
                :class="{
                  chosen: activeGroup === section.id,
                  traversed: lanes.has(section.id),
                  executing: currentLanes.has(section.id),
                  catch: section.role === 'catch',
                }"
                :aria-label="'在' + section.label + '中添加'"
                @click.stop="addBranch(id, section, $event)"
              >
                <span class="ellipsis">{{ section.label }}</span
                ><q-icon name="add" />
                <q-tooltip :delay="350"
                  >在{{ section.label }}中添加步骤</q-tooltip
                >
              </button>
              <Handle
                v-if="section.count && section.role !== 'finally'"
                type="source"
                :id="section.id"
                :connectable="false"
                :position="vertical ? Position.Bottom : Position.Right"
              />
            </div>
          </div>
          <Actions class="tools" :n="item(id)" @action="action(id, $event)" />
          <Handle
            v-if="!data.exits.some((s) => s.count && s.role !== 'finally')"
            type="source"
            :position="
              data.outlet || (vertical ? Position.Bottom : Position.Right)
            "
          />
          <button
            v-if="!data.exits.length"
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
      <template #node-note="{ data }">
        <FlowNote :note="data.note" />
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
        <article ref="startCard" class="start">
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
    <div v-if="!list.length && !notes.length" ref="welcome" class="welcome">
      <b>从左侧添加节点，或试用案例</b>
      <div class="examples">
        <section v-for="group in examples" :key="group.label">
          <div class="example-heading">
            <small>{{ group.label }}</small>
            <button
              v-if="group.items.length > 2"
              class="example-toggle"
              :aria-expanded="!!expanded[group.label]"
              @click="expanded[group.label] = !expanded[group.label]"
            >
              {{
                expanded[group.label]
                  ? "收起"
                  : "查看更多 (" + (group.items.length - 2) + ")"
              }}
              <q-icon
                :name="expanded[group.label] ? 'expand_less' : 'expand_more'"
              />
            </button>
          </div>
          <button
            v-for="item in expanded[group.label]
              ? group.items
              : group.items.slice(0, 2)"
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
        <q-tooltip>自动排布时可临时拖动，关闭后可保存手动位置</q-tooltip>
      </button>
      <button
        class="line filter"
        :class="{ on: view.dense }"
        :aria-pressed="view.dense"
        @click="view.dense = !view.dense"
      >
        <q-icon name="density_small" />紧凑模式
      </button>
      <button @click="addNote" aria-label="添加备注">
        <q-icon name="sticky_note_2" />备注
      </button>
      <button @click="emit('outline')">
        <q-icon name="account_tree" />积木视图
      </button>
    </div>
  </section>
</template>
<script setup>
import EnvironmentStatus from "./EnvironmentStatus.vue";
import { unavailable, categoryPath } from "js/composer/catalog";
import { view } from "js/composer/canvas/viewPreferences";
import Actions from "./Actions.vue";
import { examples } from "js/composer/examples";
import FlowNote from "./FlowNote.vue";
import NodeName from "./NodeName.vue";
import { walk } from "js/composer/core/document";
import { layout } from "js/composer/core/layout";

import {
  useNodePreview,
  nodeIcon,
  color,
  outputIcon,
} from "js/composer/canvas/nodePreview";
import { inject, computed, ref, watch, onMounted, onBeforeUnmount } from "vue";
import {
  VueFlow,
  BaseEdge,
  getSmoothStepPath,
  Handle,
  Position,
  useVueFlow,
} from "@vue-flow/core";
import "@vue-flow/core/dist/style.css";
const { notes, noteLayout, createNote, moveNote } = inject("flowNotes");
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
  "outline",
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
const startCard = ref();
const expanded = ref({});
const area = ref(),
  { viewport, dimensions, setCenter, zoomTo, project } = useVueFlow();
// 汇合连线沿分支外侧转弯，避免短分支的连线穿过较长分支。
function mergePath(edge) {
  return getSmoothStepPath({
    ...edge,
    centerX: props.vertical ? undefined : edge.targetX - 30,
    centerY: props.vertical ? edge.targetY - 30 : undefined,
  })[0];
}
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
  if (!view.auto) return 0;
  const { width, height } = dimensions.value;
  const space = props.vertical ? height - 120 : width - 112;
  return Math.max(
    2,
    Math.floor(
      (space / arrangeMinZoom + 72) /
        (view.dense ? (props.vertical ? 124 : 242) : props.vertical ? 264 : 322)
    )
  );
});
// 自动布局内允许临时调整，切换布局后重新整理，手动布局仍保存到流程。
const adjustments = ref(new Map());
watch([() => view.dense, () => view.auto, () => props.vertical], () =>
  adjustments.value.clear()
);
const graph = computed(() =>
    layout(
      props.list,
      props.vertical,
      capacity.value,
      adjustments.value,
      view.dense
    )
  ),
  entries = computed(() => graph.value.entries),
  nodes = computed(() => {
    const result = [...graph.value.nodes];
    // 其他布局尚未摆放的备注，优先排在起点旁边的空白处。
    for (const note of notes.value) {
      let position = note.positions[noteLayout.value];
      if (!position) {
        position = {
          x: props.vertical ? -344 : 0,
          y: props.vertical ? 0 : -260,
        };
        while (!freeSpace(position, result)) {
          if (props.vertical) position.y += 164;
          else position.x += 244;
        }
      }
      result.push({
        id: note.id,
        type: "note",
        position: { ...position },
        data: { note },
        draggable: true,
        selectable: false,
        zIndex: 3,
      });
    }
    return result;
  }),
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
function addBranch(id, section, event) {
  const path = [
    ...entries.value.get(id).path,
    { node: id, section: section.id },
  ];
  emit("add", "start", path, event.currentTarget);
}
function freeSpace(p, items) {
  return items.every((n) => {
    if (n.type === "frame") return true;
    const { x, y } = n.position;
    return (
      p.x + 236 < x ||
      p.y + 158 < y ||
      p.x > x + 258 ||
      p.y > y + (n.data.height || 144) + 14
    );
  });
}
function addNote() {
  const el = area.value;
  const zoom = viewport.value.zoom;
  for (let y = 24; y < el.clientHeight - 144 * zoom - 66; y += 48)
    for (let x = el.clientWidth - 220 * zoom - 24; x > 0; x -= 60) {
      const pos = project({ x, y });
      if (freeSpace(pos, nodes.value)) return createNote(pos);
    }
  const pos = project({ x: el.clientWidth / 2, y: el.clientHeight / 2 });
  const offset = (notes.value.length % 5) * 18;
  createNote({ x: pos.x - 110 + offset, y: pos.y - 70 + offset });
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
    if (base.type === "note") {
      moveNote(n.id, n.position);
      continue;
    }
    const dx = n.position.x - base.position.x,
      dy = n.position.y - base.position.y;
    if (capacity.value) {
      const prev = adjustments.value.get(n.id) || { x: 0, y: 0 };
      adjustments.value.set(n.id, { x: prev.x + dx, y: prev.y + dy });
      continue;
    }
    const prev = (props.vertical
      ? item(n.id).verticalOffset
      : item(n.id).offset) || { x: 0, y: 0 };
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
      capacity.value
        ? undefined
        : {
            x: p.x - (view.dense ? 86 : 120),
            y: p.y - (view.dense ? 26 : 50),
          }
    );
  }
}
function focusNode(node, zoom) {
  const { x, y } = node.position;
  setCenter(x + (view.dense ? 86 : 121), y + (view.dense ? 26 : 65), { zoom });
}
function actualSize() {
  view.zoom = 1;
  const focus = nodes.value.find(
    (n) => n.id === props.selected && n.type === "block"
  );
  if (focus) focusNode(focus, 1);
  else zoomTo(1);
}
watch(
  () => !props.list.length && !notes.value.length,
  () => center(true)
);
let frame;
function center(overview = false, minZoom = view.auto ? arrangeMinZoom : 0.08) {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (!area.value) return;
    if (!props.list.length && !notes.value.length) {
      const card = startCard.value;
      if (!card || !welcome.value) return;
      // 空画布的提示固定在屏幕上，开始节点和加号则跟随画布缩放。
      const zoom = view.zoom ?? 1;
      const insert = card.querySelector(".insert");
      const bottom = Math.max(
        card.offsetHeight,
        insert.offsetTop + insert.offsetHeight
      );
      const position = nodes.value[0].position;
      welcome.value.style.setProperty(
        "--start-space",
        bottom * zoom + 32 + "px"
      );
      const end = welcome.value.offsetTop - 20;
      setCenter(
        position.x + card.offsetWidth / 2,
        position.y + bottom + (area.value.clientHeight / 2 - end) / zoom,
        { zoom }
      );
      return;
    }
    const positions = nodes.value.map((n) => {
      const { x, y } = n.position;
      const [width, height] =
        n.type === "frame"
          ? [n.data.width, n.data.height]
          : n.type === "join"
          ? [30, 30]
          : n.type === "note"
          ? [220, 144]
          : n.type === "block"
          ? [view.dense ? 172 : 242, n.data.height]
          : view.dense
          ? [172, 52]
          : [168, 86];
      return { x, y, right: x + width, bottom: y + height };
    });
    const x = Math.min(...positions.map((p) => p.x)),
      y = Math.min(...positions.map((p) => p.y));
    const w = Math.max(...positions.map((p) => p.right)) - x,
      h = Math.max(...positions.map((p) => p.bottom)) - y;
    const zoom = Math.min(
      1,
      (area.value.clientWidth - 112) / w,
      (area.value.clientHeight - 120) / h
    );
    const focus =
      nodes.value.find((n) => n.id === props.selected) ||
      nodes.value.find((n) => n.id === props.activeGroup);
    if (focus && (!overview || minZoom === arrangeMinZoom) && zoom < 0.82)
      focusNode(focus, view.zoom ?? 0.95);
    else if (!view.zoom && !props.vertical && !overview && zoom < 0.6)
      setCenter(x + area.value.clientWidth * 0.64, y + h / 2, { zoom: 0.74 });
    else {
      // 小幅缩小即可完整展示整个分组时，避免把最右侧的汇合点裁掉。
      const scale =
        view.zoom ?? (zoom >= 0.58 ? zoom : Math.max(minZoom, zoom));
      const left = Math.min(w / 2, (area.value.clientWidth / 2 - 24) / scale);
      const top = Math.min(h / 2, (area.value.clientHeight / 2 - 32) / scale);
      setCenter(x + left, y + top, { zoom: scale });
    }
  });
}
// Closing the inspector changes the available width, not the viewport.
watch([() => props.vertical, () => view.auto, capacity], () => center(true));
watch(
  [() => props.list, () => graph.value.nodes.length, () => props.selected],
  ([list, count, id], [previous, oldCount]) => {
    if (list !== previous || !props.list.length || (!id && count !== oldCount))
      return center(!id && (list !== previous || count > oldCount));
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
        left + (view.dense ? 172 : 242) * zoom > area.value.clientWidth ||
        top + (view.dense ? 52 : 170) * zoom > area.value.clientHeight - 55
      )
        focusNode(target, zoom);
    });
  }
);
watch(
  () => [dimensions.value.width, dimensions.value.height],
  () => {
    if (!props.list.length || view.auto) center(view.auto);
  }
);
watch(
  () => view.zoom,
  () => {
    if (!props.list.length) center();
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
.branch.executing {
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
article .path-label {
  display: block;
  margin-top: 6px;
  color: var(--sub);
  font-size: 11px;
}
article:has(.insert[data-side="top"]) .tools {
  right: calc(50% + 22px);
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
article .after-control {
  color: var(--blue);
  background: var(--wash);
  padding: 2px;
  flex: none;
}
.exits {
  margin: 8px -13px -5px;
  border-top: 1px solid var(--edge);
}
.dense .exits {
  margin: 6px -8px -4px;
}
.exit {
  position: relative;
  min-width: 0;
  flex: 1;
}
.vertical.dense article:has(.lane) .exits {
  padding-left: 16px;
}
.vertical .exits {
  display: flex;
  margin-bottom: -13px;
  margin-inline: 0;
}
.vertical.dense .exits {
  margin-bottom: -10px;
}
article .branch {
  width: 100%;
  height: 26px;
  padding: 0 12px;
  color: var(--blue);
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 6px;
}
.vertical article .branch {
  justify-content: center;
  padding: 0 3px;
}
.branch:hover {
  background: var(--wash);
}
.branch i {
  font-size: 15px;
  flex: none;
}
.join {
  border: 1px solid var(--wire);
  background: var(--paper);
  color: var(--blue);
  display: grid;
  place-items: center;
  border-radius: 50%;
}
.branch.traversed:not(.executing) {
  background: var(--wash);
  color: var(--blue);
  border: 1px solid var(--blue);
}
article .branch.catch {
  color: #c66329;
}
.branch.chosen {
  background: var(--wash);
  border-color: var(--blue);
}
.join {
  width: 30px;
  height: 30px;
  padding: 0;
  min-width: 0;
}
.branch,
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
  inset: max(var(--start-space, 122px), 50% - 70px) 12px 68px;
  overflow: auto;
  text-align: center;
  pointer-events: none;
}
.welcome b {
  font-size: 15px;
}
.examples {
  margin: 14px auto 0;
  max-width: 730px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(195px, 100%), 1fr));
  gap: 16px;
  text-align: left;
  pointer-events: auto;
}
.examples .example-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 22px;
}
.examples .example-heading .example-toggle {
  background: transparent;
  color: var(--blue);
  border: 0;
  padding: 2px;
  gap: 2px;
  font-size: 12px;
}
.examples section {
  display: grid;
  align-content: start;
  gap: 7px;
}
.examples button {
  white-space: normal;
  overflow-wrap: anywhere;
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
  line-height: 1.5;
  min-height: 3em;
  margin-top: 3px;
  font-weight: 400;
}
@container (max-height: 490px) {
  .welcome {
    bottom: 64px;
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
article .insert {
  z-index: 3;
  display: grid;
  place-items: center;
  --distance: 53px;
  --half: 14px;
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
.dense article {
  width: 172px;
  padding: 10px 8px;
  border-radius: 10px;
}
.dense article small,
.dense article p,
.dense article .out,
.dense article :deep(.name button) {
  display: none;
}
.dense article.folded {
  padding-left: 32px;
}
.dense article .lane {
  width: 22px;
  height: 22px;
  padding: 0;
  margin: 0;
  justify-content: center;
  position: absolute;
  bottom: 5px;
  left: 6px;
  z-index: 1;
  font-size: 0;
}
.dense article .lane .q-icon {
  font-size: 14px;
}
.dense article:hover :deep(.name button) {
  display: inline-flex;
}
.dense .start strong {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
