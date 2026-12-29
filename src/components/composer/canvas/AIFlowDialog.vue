<template>
  <button type="button" class="canvas-action draw" @click="start">
    <q-icon name="auto_awesome" />AI 绘制
  </button>
  <q-dialog v-model="open" :persistent="busy || execution || changed">
    <q-card
      class="composer-canvas ai-flow"
      :style="{ '--accent': $root.activeTheme?.accent || $root.accentColor }"
    >
      <header class="line">
        <q-icon name="auto_awesome" color="primary" size="21px" /><b>AI 绘制</b>
        <small>{{
          blank
            ? history.length
              ? "独立草稿"
              : "空白草稿"
            : "基于当前画布编辑"
        }}</small>
        <button
          v-if="blank && !busy && !history.length && hasOriginal"
          @click="useOriginal"
        >
          从原画布开始</button
        ><q-space />
        <button @click="close" aria-label="关闭">
          <q-icon name="close" />
          <q-tooltip>关闭 AI 绘制</q-tooltip>
        </button>
      </header>
      <div class="workspace">
        <div class="chat" :inert="!!execution && !busy">
          <AIAssistantSideBar
            ref="assistant"
            :canvas-adapter="adapter"
            :session-key="'canvas:' + (commandId || 'new')"
          />
          <small
            >草稿和撤销记录仅存本机。助手可读取节点配置，请先移除敏感信息。</small
          >
        </div>
        <div class="preview">
          <div class="line tabs">
            <q-select
              dense
              borderless
              :options="draft"
              option-value="id"
              option-label="label"
              emit-value
              map-options
              v-model="active"
              aria-label="预览流程"
            />
            <q-space />
            <button
              v-for="tab in ['原画布', '草稿预览', '代码']"
              :key="tab"
              :class="{ on: mode === tab }"
              @click="mode = tab"
            >
              {{ tab }}
            </button>
            <button
              v-if="execution"
              class="stop-draft"
              aria-label="终止草稿"
              @click="stop"
            >
              <q-icon name="stop_circle" size="21px" />终止
            </button>
            <button
              v-else
              class="run-draft"
              aria-label="运行草稿"
              :disabled="busy || !draft[0]?.nodes.length"
              @click="run"
            >
              <q-icon name="play_arrow" size="21px" />
              <q-tooltip>运行当前草稿的主流程，不应用到画布</q-tooltip>
            </button>
          </div>
          <pre v-if="mode === '代码'">{{ source }}</pre>
          <FlowOutline
            v-else-if="info"
            :key="active + mode"
            :info="info"
            :step="mode === '草稿预览' ? step : null"
            :status="status"
            @select="active = $event"
          />
          <small v-else class="q-pa-md">原画布中没有该子流程</small>
        </div>
      </div>
      <footer class="line">
        <button
          :disabled="!history.length || busy || !!execution"
          @click="undo"
        >
          <q-icon name="undo" />撤销草稿修改
        </button>
        <small>{{
          notice ||
          (changed ? "待应用 · 请检查节点和代码，应用后可撤销" : "尚未更改画布")
        }}</small>
        <q-space />
        <q-btn
          unelevated
          color="primary"
          label="应用到画布"
          :disable="busy || !!execution || !changed"
          @click="apply"
        />
      </footer>
    </q-card>
  </q-dialog>
</template>
<script setup>
import { computed, onUnmounted, ref, shallowRef, watch } from "vue";
import { useQuasar } from "quasar";
import AIAssistantSideBar from "components/ai/AIAssistantSideBar.vue";
import FlowOutline from "./FlowOutline.vue";
import { aiConversationStore } from "js/aiConversationStore";
import { copy, flow } from "js/composer/core/document";
import { overview } from "js/composer/core/overview";
import { runDiagnostics } from "js/composer/runDiagnostics";
import { editorRun } from "js/composer/core/trace";
import { compile } from "js/composer/core/compile";

const props = defineProps({
  globals: Array,
  flows: Array,
  current: String,
  parent: String,
  selection: String,
  commandId: String,
});
const emit = defineEmits(["apply", "run"]);
const $q = useQuasar();
let thread = "",
  base;
const notice = ref("");
watch(
  () => props.commandId,
  (code, previous) => {
    if (!previous && code) aiConversationStore.moveCanvasThread(thread, code);
  }
);
const open = ref(false),
  busy = ref(false),
  draft = shallowRef([]),
  history = ref([]),
  active = ref("main"),
  mode = ref("草稿预览"),
  assistant = ref();
const blank = ref(false);
const execution = shallowRef(null),
  step = shallowRef(null),
  status = ref("");
function startRun(context) {
  if (!open.value || execution.value) throw Error("草稿已关闭或正在运行");
  execution.value = context;
  step.value = null;
  status.value = "执行中";
  mode.value = "草稿预览";
  active.value = "main";
  context.trackDisposer(() => {
    execution.value = null;
    status.value = context.isAborted
      ? "已终止"
      : context.status === "error"
      ? "运行失败"
      : "已结束";
  });
  return (next) => {
    step.value = next;
    active.value = next.flow;
  };
}
function stopRun() {
  execution.value?.abort("已手动终止");
}
function stop() {
  if (busy.value) assistant.value?.stopStreaming();
  stopRun();
}
watch(
  draft,
  () => {
    step.value = null;
  },
  { flush: "sync" }
);
onUnmounted(stopRun);
const hasOriginal = computed(
  () => props.flows.length > 1 || props.flows[0]?.nodes.length
);
const changed = computed(
  () =>
    (!blank.value || history.value.length > 0) &&
    JSON.stringify(draft.value) !== JSON.stringify(props.flows)
);
const info = computed(() =>
  overview(mode.value === "原画布" ? props.flows : draft.value).get(
    active.value
  )
);
const source = computed(() => {
  try {
    return compile(draft.value);
  } catch (e) {
    return e.message;
  }
});
function clearLocalDraft({ detail }) {
  if (open.value && detail.includes("drafts")) restore(thread, blank.value);
}
window.addEventListener("qc-agent-cleared", clearLocalDraft);
onUnmounted(() =>
  window.removeEventListener("qc-agent-cleared", clearLocalDraft)
);

let version = 0;
const adapter = shallowRef();
// 编辑成功、撤销后立即保存。关闭时再保存一次以记录预览位置，失败时保留放弃确认。
function checkpoint(id = thread) {
  thread = id;
  if (!id) return;
  try {
    aiConversationStore.saveCanvas(id, {
      base,
      blank: blank.value,
      flows: draft.value,
      history: history.value,
      active: active.value,
    });
    notice.value = "草稿已保存在本机 · 可从历史对话恢复";
    return true;
  } catch {
    notice.value = "本机草稿保存失败，请应用并保存命令后再退出";
    return false;
  }
}
function useOriginal() {
  const id = thread;
  restore("");
  if (id) checkpoint(id);
}
function restore(id, fresh = false) {
  blank.value = fresh;
  thread = id;
  notice.value = "";
  base = copy(props.flows);
  active.value = fresh ? "main" : props.current;
  draft.value = fresh ? [flow()] : copy(props.flows);
  history.value = [];
  mode.value = "草稿预览";
  try {
    const saved = aiConversationStore.loadCanvas(id);
    if (!saved) return;
    const current = JSON.stringify(props.flows);
    const same = JSON.stringify(saved.flows) === current;
    if (same && !saved.history.length && !saved.blank) return;
    blank.value = !!saved.blank;
    base = saved.base;
    draft.value = saved.flows;
    history.value = saved.history;
    active.value = draft.value.some((f) => f.id === saved.active)
      ? saved.active
      : "main";
    notice.value = same
      ? "已恢复本机撤销记录"
      : JSON.stringify(base) === current
      ? "已恢复本机草稿 · 待应用"
      : "原画布已变化 · 应用草稿会替换当前内容，请先对比";
  } catch {
    notice.value = "本机草稿读取失败，当前显示原画布";
  }
}
function start() {
  const token = ++version;
  const previous = thread;
  restore("");
  busy.value = false;
  mode.value = "草稿预览";
  adapter.value = {
    // 新建流程共用历史入口，首次打开只允许手动选取以前的草稿。
    initialThread(active) {
      if (!props.commandId) return previous;
      // 新的手动编辑优先，过期快照只能由用户从历史中明确选取。
      try {
        const saved = aiConversationStore.loadCanvas(active);
        const current = JSON.stringify(props.flows);
        if (
          saved &&
          JSON.stringify(saved.base) !== current &&
          JSON.stringify(saved.flows) !== current
        )
          return "";
      } catch {
        return "";
      }
      return active;
    },
    restore,
    checkpoint,
    select(id) {
      if (version !== token) return;
      if (blank.value && id && !thread && !history.value.length) checkpoint(id);
      thread = id;
    },
    startRun,
    stopRun,
    globals: props.globals,
    get active() {
      return blank.value ? active.value : props.parent;
    },
    get selection() {
      return blank.value ? undefined : props.selection;
    },
    read: () => draft.value,
    busy(value) {
      if (token === version) busy.value = value;
    },
    preview(next) {
      if (token !== version || !open.value) throw Error("画布已关闭");
      history.value.push(draft.value);
      if (history.value.length > 30) history.value.shift();
      draft.value = next;
      mode.value = "草稿预览";
    },
  };
  open.value = true;
}
function undo() {
  draft.value = history.value.pop();
  if (!draft.value.some((f) => f.id === active.value)) active.value = "main";
  mode.value = "草稿预览";
  checkpoint();
}
function close() {
  stop();
  if (thread && (history.value.length || changed.value) && checkpoint()) {
    open.value = false;
    return;
  }
  if (!changed.value) {
    open.value = false;
    return;
  }
  $q.dialog({
    title: "草稿未保存，仍要关闭？",
    message: "未应用的修改将丢失，原画布保持不变。",
    cancel: true,
    ok: "放弃",
  }).onOk(() => {
    open.value = false;
  });
}
function run() {
  if (busy.value || !draft.value[0]?.nodes.length) return;
  try {
    const flows = copy(draft.value);
    const trace = runDiagnostics(flows);
    emit("run", {
      flows,
      [editorRun]: {
        code: compile(flows, trace),
        start(entry, context) {
          trace.bind(context, startRun);
          return { [trace.name]: trace.probe };
        },
      },
    });
  } catch (e) {
    $q.notify({ type: "negative", message: e.message });
  }
}
function apply() {
  if (!changed.value || busy.value) return;
  checkpoint();
  emit("apply", draft.value, active.value);
  open.value = false;
}
</script>
<style scoped>
.ai-flow {
  width: 1140px;
  max-width: 95vw;
  height: 740px;
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  background: var(--base);
}
header,
footer {
  padding: 12px 18px;
  flex: none;
}
header {
  border-bottom: 1px solid var(--edge);
  font-size: 16px;
}
footer {
  border-top: 1px solid var(--edge);
}
.workspace {
  display: grid;
  grid-template-columns: minmax(360px, 41%) 1fr;
  min-height: 0;
  flex: 1;
}
.chat,
.preview {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.chat {
  border-right: 1px solid var(--edge);
}
.chat :deep(.ai-assistant),
.preview :deep(.outline) {
  flex: 1;
  min-height: 0;
}
/* 只增加画布侧栏的内容留白，滚动条仍贴右侧分隔线。 */
.chat :deep(.chat-history) {
  padding-inline: 10px;
}
.chat :deep(.composer) {
  margin-inline: 18px;
}
.chat > small {
  text-align: center;
  padding: 0 18px 10px;
}
.tabs {
  padding: 4px 16px;
  border-bottom: 1px solid var(--edge);
}
.tabs .stop-draft {
  color: var(--q-negative);
  white-space: nowrap;
}
.tabs .run-draft {
  color: var(--accent);
  display: grid;
  place-items: center;
  padding: 5px;
}
.tabs .q-select {
  min-width: 120px;
  max-width: 45%;
}
small {
  font-size: 12px;
  color: var(--sub);
}
pre {
  margin: 0;
  padding: 16px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
}
</style>
