<template>
  <div class="composer" :class="{ wide: management }">
    <q-input
      ref="input"
      :model-value="prompt"
      @update:model-value="$emit('update:prompt', $event)"
      type="textarea"
      borderless
      dense
      autogrow
      :disable="streamingResponse"
      :placeholder="
        management
          ? '描述你想实现的功能，例如「创建一个网络测速工具」…'
          : '描述需求，或询问选中的代码…'
      "
      @keydown.enter.exact="submitOnEnter"
    />
    <div class="row items-center no-wrap">
      <ModelPicker
        ref="picker"
        :model-value="selectedApi"
        @update:model-value="$emit('update:selectedApi', $event)"
      />
      <q-space v-if="management" />

      <ConversationHistory
        :compact="!management"
        :items="threads"
        :active="threadId"
        :disable="streamingResponse"
        @select="$emit('select', $event)"
        @rename="(id, title) => $emit('rename', id, title)"
        @remove="$emit('remove', $event)"
      />
      <q-btn
        flat
        dense
        :round="!management"
        :size="management ? undefined : 'sm'"
        :label="management ? '新对话' : ''"
        icon="add"
        aria-label="新对话"
        :disable="streamingResponse"
        @click="$emit('select', '')"
      />

      <q-btn
        flat
        dense
        round
        size="sm"
        v-if="hasMessages"
        icon="code"
        :color="renderMd ? 'primary' : undefined"
        @click="$emit('update:renderMd', !renderMd)"
      >
        <q-tooltip>{{ renderMd ? "查看原文" : "渲染 Markdown" }}</q-tooltip>
      </q-btn>
      <q-btn
        flat
        dense
        round
        size="sm"
        icon="tune"
        aria-label="AI 设置"
        @click="$refs.picker.configure()"
      />
      <q-btn
        v-if="management"
        flat
        dense
        round
        size="sm"
        icon="help_outline"
        aria-label="帮助"
        @click="help"
        ><q-tooltip>使用帮助</q-tooltip></q-btn
      >
      <q-btn
        v-if="closable"
        flat
        dense
        round
        size="sm"
        icon="close"
        aria-label="收起助手"
        @click="$emit('close')"
      />
      <q-btn
        v-if="hasTaskChanges"
        flat
        dense
        round
        size="sm"
        icon="undo"
        :disable="streamingResponse"
        @click="$emit('rollback')"
      >
        <q-tooltip>回滚本次任务</q-tooltip>
      </q-btn>
      <q-btn
        round
        unelevated
        size="sm"
        :aria-label="streamingResponse ? '停止' : '发送'"
        :disable="!streamingResponse && !prompt.trim()"
        :color="streamingResponse ? 'negative' : 'primary'"
        :icon="streamingResponse ? 'stop' : 'arrow_upward'"
        @click="$emit('submit')"
      >
        <q-tooltip>{{
          streamingResponse ? "停止" : "Enter 发送，Shift+Enter 换行"
        }}</q-tooltip>
      </q-btn>
    </div>
  </div>
</template>
<script setup>
import { ref } from "vue";
import ConversationHistory from "./ConversationHistory.vue";
import ModelPicker from "../models/ModelPicker.vue";
defineProps({
  management: Boolean,
  selectedApi: Object,
  prompt: String,
  threads: Array,
  threadId: String,
  streamingResponse: Boolean,
  renderMd: Boolean,
  hasMessages: Boolean,
  closable: Boolean,
  hasTaskChanges: Boolean,
});
const emit = defineEmits([
  "select",
  "rename",
  "remove",
  "update:prompt",
  "update:selectedApi",
  "update:renderMd",
  "close",
  "submit",
  "rollback",
]);
const input = ref(null),
  picker = ref(null);
function submitOnEnter(event) {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  emit("submit");
}
function help() {
  window.showUb.help("#KUCwm");
}
defineExpose({
  focus: () => input.value.focus(),
  openModels: () => {
    picker.value.open = true;
  },
});
</script>
<style scoped>
.composer {
  margin: 9px;
  padding: 4px 9px 8px;
  border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
  background: color-mix(in srgb, var(--utools-bg-color) 46%, transparent);
  box-shadow: 0 2px 8px #00000007;
  border-radius: 12px;
}
.composer:focus-within {
  border-color: var(--q-primary);
}
.composer .row {
  gap: 4px;
}
.composer :deep(textarea) {
  min-height: 54px;
  max-height: 120px;
  overflow-y: auto;
  font-size: 13px;
}

.composer.wide {
  width: min(620px, 92%);
  margin-inline: auto;
  padding: 10px 14px 12px;
  border-radius: 17px;
  background: color-mix(in srgb, var(--utools-bg-color) 72%, transparent);
  box-shadow: 0 8px 26px #0000000a;
}
.composer.wide :deep(textarea) {
  font-size: 14px;
}
.composer:not(.wide) .row {
  gap: 0;
}
.composer:not(.wide) :deep(.model-picker) {
  flex: 1;
  margin-right: auto;
  padding: 2px;
  min-width: 0;
}

.wide .row :deep(.q-btn--flat) {
  font-size: 12px;
  border-radius: 8px;
  padding: 4px 6px;
}
.wide .row :deep(.q-icon) {
  font-size: 17px;
}
.composer:not(.wide) .row :deep(.q-btn) {
  min-width: 0;
}
.composer:not(.wide) .row :deep(.q-btn:not(.trigger)) {
  width: 25px;
  font-size: 11px;
}
</style>
