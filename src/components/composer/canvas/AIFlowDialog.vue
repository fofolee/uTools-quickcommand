<template>
  <q-btn
    flat
    dense
    color="primary"
    icon="auto_awesome"
    label="AI 绘制"
    @click="start"
  />
  <q-dialog v-model="open" :persistent="busy || changed">
    <q-card
      class="composer-canvas ai-flow"
      :style="{ '--accent': $root.activeTheme?.accent || $root.accentColor }"
    >
      <header class="line">
        <q-icon name="auto_awesome" color="primary" size="21px" /><b>AI 绘制</b>
        <small>基于当前画布编辑</small><q-space />
        <button @click="close" aria-label="关闭">
          <q-icon name="close" />
        </button>
      </header>
      <div class="workspace">
        <div class="chat">
          <AIAssistantSideBar
            ref="assistant"
            :canvas-adapter="adapter"
            :session-key="'canvas:' + (commandId || session)"
          />
          <small>助手可按需读取节点配置。请先移除敏感信息。</small>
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
              v-for="tab in ['原画布', '预览', '代码']"
              :key="tab"
              :class="{ on: mode === tab }"
              @click="mode = tab"
            >
              {{ tab }}
            </button>
          </div>
          <pre v-if="mode === '代码'">{{ source }}</pre>
          <FlowOutline
            v-else-if="info"
            :key="active + mode"
            :info="info"
            @select="active = $event"
          />
          <small v-else class="q-pa-md">原画布中没有该子流程</small>
        </div>
      </div>
      <footer class="line">
        <button :disabled="!history.length || busy" @click="undo">
          <q-icon name="undo" />撤销草稿修改
        </button>
        <small>{{
          changed ? "待应用 · 请检查节点和代码，应用后可撤销" : "尚未更改画布"
        }}</small>
        <q-space />
        <q-btn flat label="取消" @click="close" />
        <q-btn
          unelevated
          color="primary"
          label="应用到画布"
          :disable="busy || !changed"
          @click="apply"
        />
      </footer>
    </q-card>
  </q-dialog>
</template>
<script setup>
import { computed, ref, shallowRef } from "vue";
import { useQuasar } from "quasar";
import AIAssistantSideBar from "components/ai/AIAssistantSideBar.vue";
import FlowOutline from "./FlowOutline.vue";
import { copy, id } from "js/composer/core/document";
import { overview } from "js/composer/core/overview";
import { compile } from "js/composer/core/compile";

const props = defineProps({
  globals: Array,
  flows: Array,
  current: String,
  parent: String,
  selection: String,
  commandId: String,
});
const emit = defineEmits(["apply"]);
const $q = useQuasar(),
  session = id();
const open = ref(false),
  busy = ref(false),
  draft = shallowRef([]),
  history = ref([]),
  active = ref("main"),
  mode = ref("预览"),
  assistant = ref();
const changed = computed(
  () => JSON.stringify(draft.value) !== JSON.stringify(props.flows)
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
let version = 0;
const adapter = shallowRef();
function start() {
  const token = ++version;
  active.value = props.current;
  draft.value = copy(props.flows);
  history.value = [];
  busy.value = false;
  mode.value = "预览";
  adapter.value = {
    globals: props.globals,
    active: props.parent,
    selection: props.selection,
    read: () => draft.value,
    busy(value) {
      if (token === version) busy.value = value;
    },
    preview(next) {
      if (token !== version || !open.value) throw Error("画布已关闭");
      history.value.push(draft.value);
      if (history.value.length > 30) history.value.shift();
      draft.value = next;
      mode.value = "预览";
    },
  };
  open.value = true;
}
function undo() {
  draft.value = history.value.pop();
  if (!draft.value.some((f) => f.id === active.value))
    active.value = props.current;
  mode.value = "预览";
}
function close() {
  if (busy.value) assistant.value?.stopStreaming();
  if (!changed.value) {
    open.value = false;
    return;
  }
  $q.dialog({
    title: "放弃草稿？",
    message: "未应用的修改将丢失，原画布保持不变。",
    cancel: true,
    ok: "放弃",
  }).onOk(() => {
    open.value = false;
  });
}
function apply() {
  if (!changed.value || busy.value) return;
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
.chat > small {
  text-align: center;
  padding-bottom: 8px;
}
.tabs {
  padding: 4px 16px;
  border-bottom: 1px solid var(--edge);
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
