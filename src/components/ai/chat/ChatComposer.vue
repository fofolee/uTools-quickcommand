<template>
  <div
    class="composer"
    :class="{ wide: management }"
    @paste="paste"
    @dragover.prevent
    @drop.prevent.stop="add($event.dataTransfer.files)"
  >
    <input
      hidden
      ref="fileInput"
      type="file"
      multiple
      @change="
        add($event.target.files);
        $event.target.value = '';
      "
    />
    <div v-if="attachments.length" class="attachments">
      <div v-for="(file, i) in attachments" :key="i">
        <img v-if="file.url" :src="file.url" :alt="file.name" />
        <span v-else class="document" :title="file.name">
          <q-icon name="description" size="16px" />
          <span class="ellipsis">{{ file.name }}</span>
        </span>
        <button
          aria-label="移除附件"
          :disabled="busy"
          @click="
            attachments.splice(i, 1);
            error = '';
          "
        >
          <q-icon name="close" />
        </button>
      </div>
    </div>
    <small v-if="error" class="text-negative">{{ error }}</small>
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
          : canvas ? '描述新流程，或继续修改当前草稿…' : '描述需求，或询问选中的代码…'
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

      <q-btn
        flat
        round
        dense
        size="sm"
        aria-label="添加附件"
        icon="attach_file"
        :loading="busy"
        :disable="streamingResponse || attachments.length >= 4"
        @click="fileInput.click()"
      >
        <q-tooltip>图片、文本、代码、DOCX、XLSX、PPTX · 支持粘贴或拖入，仅本轮发送</q-tooltip>
      </q-btn>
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
        :icon="mdiCommentPlusOutline"
        aria-label="新对话"
        :disable="streamingResponse"
        @click="$emit('select', '')"
      />

      <ChatMoreMenu
        :has-messages="hasMessages"
        :render-md="renderMd"
        @update:render-md="$emit('update:renderMd', $event)"
      />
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
        class="send-button"
        round
        unelevated
        size="sm"
        :aria-label="streamingResponse ? '停止' : '发送'"
        :disable="
          busy || (!streamingResponse && !prompt.trim() && !attachments.length)
        "
        :color="streamingResponse ? 'negative' : 'primary'"
        :icon="streamingResponse ? 'stop' : 'arrow_upward'"
        @click="submit(emit)"
      >
        <q-tooltip>{{
          streamingResponse ? "停止" : "Enter 发送，Shift+Enter 换行"
        }}</q-tooltip>
      </q-btn>
    </div>
  </div>
</template>
<script setup>
import { mdiCommentPlusOutline } from "@quasar/extras/mdi-v6/index.mjs";
import { useChatAttachments } from "js/ai/chatAttachments";
import { ref, computed } from "vue";
import ChatMoreMenu from "./ChatMoreMenu.vue";
import ConversationHistory from "./ConversationHistory.vue";
import ModelPicker from "../models/ModelPicker.vue";
const props = defineProps({
  management: Boolean,
  canvas: Boolean,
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
const { attachments, busy, error, reset, add, paste, submit } = useChatAttachments(props);
const fileInput = ref(null);
const input = ref(null),
  picker = ref(null);
function submitOnEnter(event) {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  submit(emit);
}
defineExpose({
  reset,
  hasAttachments: computed(() => busy.value || attachments.value.length > 0),
  focus: () => input.value.focus(),
  openModels: () => {
    picker.value.open = true;
  },
});
</script>
<style scoped>
.document {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px;
  max-width: 132px;
  background: var(--ai-surface);
  border-radius: 8px;
}
.attachments {
  flex-wrap: wrap;
  display: flex;
  gap: 8px;
  margin: 6px 0;
}
.attachments div {
  position: relative;
}
.attachments img {
  width: 46px;
  height: 46px;
  border-radius: 8px;
  object-fit: cover;
}
.attachments button {
  border: none;
  border-radius: 50%;
  width: 17px;
  height: 17px;
  position: absolute;
  right: -4px;
  top: -4px;
  background: #333;
  color: white;
  display: grid;
  place-content: center;
  cursor: pointer;
}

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
  width: var(--chat-width);
  margin-inline: auto;
  padding: 0.83em 1.17em 1em;
  border-radius: 17px;
  background: var(
    --card-glass,
    color-mix(in srgb, var(--utools-bg-color) 72%, transparent)
  );
  backdrop-filter: var(--workbench-blur, none);
  box-shadow: 0 8px 26px #0000000a;
}
.composer.wide :deep(textarea) {
  font-size: var(--prompt-size, 14px);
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
  font-size: inherit;
  border-radius: 8px;
  padding: 4px 6px;
}
.wide .row :deep(.q-icon) {
  font-size: 17px;
}
.composer:not(.wide) .row > .q-btn:not(.send-button) {
  flex: 0 0 26px;
  min-width: 0;
  font-size: 11px;
}
.composer .send-button {
  flex: none;
  width: 30px;
  height: 30px;
  min-width: 0;
  min-height: 0;
}
</style>
