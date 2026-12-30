<template>
  <div class="outline">
    <header class="line">
      <q-icon name="account_tree" /><b>执行结构</b
      ><small>{{ info.count }} 个节点</small><q-space />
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
      <div class="line end">
        <q-icon name="play_circle" class="start" />开始
        <small v-if="info.flow.params.length"
          >传入 {{ info.flow.params.map((p) => p.label).join("、") }}</small
        >
      </div>
      <template v-for="r in info.rows" :key="r.id">
        <div
          v-if="
            r.id === step?.id ||
            !only ||
            r.ports?.length ||
            r.section ||
            r.n?.sections ||
            r.target ||
            r.n?.kind === 'return'
          "
          class="step"
          :class="{
            muted: r.disabled,
            current: r.id === step?.id,
            executing:
              status === '执行中' &&
              (r.id === step?.id || step?.sections.includes(r.id)),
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
          <div v-if="r.section" class="line route">
            <q-icon
              :name="
                r.section.role === 'catch'
                  ? 'warning_amber'
                  : 'subdirectory_arrow_right'
              "
            />{{ r.section.label
            }}<small v-if="!r.section.nodes.length">暂无步骤</small>
          </div>
          <div v-else class="node">
            <div class="line">
              <span class="badge" :style="{ background: color(r.n) }"
                ><q-icon :name="nodeIcon(r.n)"
              /></span>
              <div class="text line">
                <div class="line">
                  <b class="ellipsis"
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
                @click="$emit('select', r.target.id)"
              >
                <q-icon name="functions" /><span class="ellipsis">{{
                  r.target.label
                }}</span
                ><q-icon name="arrow_forward" />
                <q-tooltip :delay="350">{{
                  "查看 " + r.target.label
                }}</q-tooltip>
              </button>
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
              <small class="num">{{ String(r.number).padStart(2, "0") }}</small>
            </div>
          </div>
        </div>
      </template>
      <div class="empty" v-if="!info.count || (only && !info.outputs)">
        {{
          info.count
            ? "当前流程暂无可用输出"
            : "在画布添加节点后，这里会显示执行路径和输出。"
        }}
      </div>
      <div class="line end"><q-icon name="stop_circle" />结束</div>
    </div>
  </div>
</template>
<script setup>
import { ref, watchPostEffect } from "vue";
import {
  nodeIcon,
  outputIcon,
  color,
  useNodePreview,
} from "js/composer/canvas/nodePreview";
const props = defineProps({ info: Object, step: Object, status: String });
const tree = ref();
watchPostEffect(() => {
  if (props.step)
    tree.value?.querySelector(".current")?.scrollIntoView({ block: "nearest" });
});
defineEmits(["select"]);
const only = ref(false);
const { subtitle } = useNodePreview(() => props.info.flow.nodes, () => props.info.flow.locals);
</script>
<style scoped>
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
.executing .node,
.executing .route {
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
</style>
