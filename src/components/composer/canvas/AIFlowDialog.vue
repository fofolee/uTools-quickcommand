<template>
  <q-btn
    flat
    dense
    color="primary"
    icon="auto_awesome"
    label="AI 绘制"
    @click="open = true"
  />
  <q-dialog v-model="open" @before-hide="reset">
    <q-card
      class="composer-canvas ai-flow"
      :style="{ '--accent': $root.activeTheme?.accent || $root.accentColor }"
    >
      <header class="line">
        <q-icon name="auto_awesome" color="primary" size="21px" />
        <b>AI 绘制</b>
        <q-space />
        <button v-close-popup aria-label="关闭"><q-icon name="close" /></button>
      </header>
      <div class="workspace">
        <section>
          <b>想让流程完成什么？</b>
          <q-input
            v-model="prompt"
            outlined
            autofocus
            type="textarea"
            rows="5"
            maxlength="4000"
            aria-label="流程描述"
            :disable="busy"
            placeholder="描述输入、处理步骤和期望结果…"
            @update:model-value="clearDraft"
          />
          <small>试试这些示例</small>
          <div class="line">
            <button
              v-for="(example, label) in examples"
              :key="label"
              class="jump"
              :disabled="busy"
              @click="
                prompt = example;
                clearDraft();
              "
            >
              {{ label }}
            </button>
          </div>
          <small
            >支持文本和数组处理、分支、循环、复制和通知。只发送你的描述和节点说明，不上传现有流程。</small
          >
          <div v-if="error" role="alert" class="text-negative">{{ error }}</div>
          <q-space />
          <div class="line">
            <ModelPicker
              ref="picker"
              v-model="model"
              :class="{ 'disabled no-pointer-events': busy }"
            />
            <q-space />
            <q-btn v-if="busy" flat label="停止" @click="stop" />
            <q-btn
              v-else
              unelevated
              color="primary"
              :disable="!prompt.trim()"
              :label="draft ? '重新生成' : '生成预览'"
              @click="generate"
            />
          </div>
        </section>
        <FlowOutline v-if="preview" :info="preview" />
        <div v-else class="placeholder">
          <q-spinner v-if="busy" color="primary" size="32px" />
          <q-icon v-else name="account_tree" size="36px" color="primary" />
          <b>{{ busy ? "正在绘制流程…" : "流程预览" }}</b>
          <small>{{
            busy ? "生成后可检查每一步" : "生成后在这里查看执行顺序和变量引用"
          }}</small>
        </div>
      </div>
      <footer class="line">
        <small class="ellipsis"
          >追加到「{{ target }}」末尾，可撤销，不会自动运行</small
        >
        <q-space />
        <q-btn flat label="取消" v-close-popup />
        <q-btn
          unelevated
          color="primary"
          label="添加到画布"
          :disable="!draft"
          @click="apply"
        />
      </footer>
    </q-card>
  </q-dialog>
</template>
<script setup>
import { ref, computed, onBeforeUnmount } from "vue";
import ModelPicker from "components/ai/models/ModelPicker.vue";
import FlowOutline from "./FlowOutline.vue";
import { buildFlow, flowPrompt } from "js/composer/core/aiFlow";
import { aiCatalog } from "js/composer/aiCatalog";
import { overview } from "js/composer/core/overview";
import { copy, namePorts } from "js/composer/core/document";

const props = defineProps({ current: Object, globals: Array, target: String });
const emit = defineEmits(["apply"]);
const open = ref(false),
  busy = ref(false),
  prompt = ref(""),
  model = ref({}),
  picker = ref(),
  draft = ref(null),
  error = ref("");
const examples = {
  整理文本: "把「  hello world  」去掉首尾空格并转为大写，复制到剪贴板。",
  列表去重: "将红色、蓝色、红色按顿号拆分，去重后用逗号连接并显示。",
  循环判断:
    "遍历分数 85、48、98，逐个判断是否达到 60 分，分别显示「通过」或「继续练习」。",
};
const preview = computed(() => {
  if (!draft.value) return null;
  const f = copy(draft.value);
  const current = copy(props.current);
  current.nodes.push(...f.nodes);
  namePorts(current);
  return overview([f]).get("main");
});
let request = 0,
  controller;
function stop() {
  request++;
  busy.value = false;
  controller?.abort?.();
  controller = null;
}
function clearDraft() {
  draft.value = null;
  error.value = "";
}
function reset() {
  stop();
  clearDraft();
  prompt.value = "";
}
onBeforeUnmount(stop);
async function generate() {
  if (busy.value || !prompt.value.trim()) return;
  if (!model.value.model) {
    picker.value.open = true;
    return;
  }
  const id = ++request;
  busy.value = true;
  clearDraft();
  try {
    const res = await window.quickcommand.askAI(
      {
        system: flowPrompt(aiCatalog, props.globals),
        prompt: prompt.value.trim(),
      },
      { ...model.value },
      {
        showProcessBar: false,
        onFetch(c) {
          if (id === request) controller = c;
          else c?.abort?.();
        },
      }
    );
    if (id !== request) return;
    if (!res.success) throw Error(res.error || "生成失败，请检查模型配置");
    draft.value = buildFlow(res.result, aiCatalog, props.globals);
  } catch (e) {
    if (id === request) error.value = e.message || "生成失败，请重试";
  } finally {
    if (id === request) {
      busy.value = false;
      controller = null;
    }
  }
}
function apply() {
  if (!draft.value) return;
  emit("apply", draft.value.nodes);
  open.value = false;
}
</script>
<style scoped>
.ai-flow {
  width: 960px;
  max-width: 94vw;
  height: 560px;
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
  grid-template-columns: 40% 60%;
  min-height: 0;
  flex: 1;
}
section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  overflow: auto;
  border-right: 1px solid var(--edge);
}
small {
  color: var(--sub);
  font-size: 12px;
  line-height: 1.7;
}
.placeholder {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 12px;
  background: radial-gradient(var(--edge) 0.8px, transparent 1px) 0 0/18px 18px,
    var(--ground);
}
[role="alert"] {
  overflow-wrap: anywhere;
  font-size: 12px;
}
section :deep(.q-field__control),
.q-btn {
  border-radius: 9px;
}
</style>
