<template>
  <section
    class="ai-assistant"
    :class="{ management, landing: management && !chatHistory.length }"
  >
    <header v-if="management" class="row items-center no-wrap">
      <q-btn
        flat
        round
        dense
        icon="arrow_back"
        aria-label="返回命令列表"
        @click="$emit('close')"
      />
      <strong>AI 工作台</strong>
      <q-space />
      <ConversationHistory
        :items="threads"
        :active="threadId"
        :disable="streamingResponse"
        @select="selectThread"
        @rename="renameThread"
        @remove="removeThread"
      />
      <q-btn
        flat
        dense
        icon="add"
        label="新对话"
        :disable="streamingResponse"
        @click="selectThread('')"
      />
      <q-btn
        flat
        dense
        round
        icon="tune"
        aria-label="AI 设置"
        @click="settings = true"
      />
      <q-btn
        flat
        dense
        round
        icon="help_outline"
        aria-label="帮助"
        @click="openAIAssistantHelp"
      />
    </header>

    <q-dialog v-model="settings"><AIConfig /></q-dialog>
    <AIChatHistory
      :key="threadId"
      v-if="chatHistory.length"
      :messages="chatHistory"
      :streaming="streamingResponse"
      :render-md="renderMd"
      @undo-edit="undoLastEdit"
    />
    <div v-else-if="management" class="hero">
      <q-icon name="auto_awesome" size="34px" color="primary" />
      <h1>今天想自动化什么？</h1>
      <p>用一句话创建、运行和管理命令，也可以问我怎么用。</p>
    </div>
    <div v-if="!chatHistory.length" class="welcome">
      <strong v-if="!management">想对当前脚本做什么？</strong>
      <button
        v-for="item in suggestions"
        :key="item.text"
        @click="suggest(item.text)"
      >
        <q-icon :name="item.icon" size="16px" />{{ item.text }}
        <q-icon v-if="management" name="north_east" size="13px" class="hint" />
      </button>
    </div>

    <button
      v-if="management && !chatHistory.length && threads.length"
      class="recent"
      @click="selectThread(threads[0].id)"
    >
      <q-icon name="history" size="16px" />继续上次对话 · {{ threads[0].title }}
    </button>
    <div class="composer">
      <q-input
        ref="input"
        v-model="prompt"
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
        <ModelPicker ref="picker" v-model="selectedApi" />
        <q-space />
        <template v-if="!management">
          <ConversationHistory
            compact
            :items="threads"
            :active="threadId"
            :disable="streamingResponse"
            @select="selectThread"
            @rename="renameThread"
            @remove="removeThread"
          />
          <q-btn
            flat
            dense
            round
            size="sm"
            icon="add"
            aria-label="新对话"
            :disable="streamingResponse"
            @click="selectThread('')"
          />
        </template>
        <q-btn
          flat
          dense
          round
          size="sm"
          v-if="chatHistory.length"
          icon="code"
          :color="renderMd ? 'primary' : undefined"
          @click="renderMd = !renderMd"
        >
          <q-tooltip>{{ renderMd ? "查看原文" : "渲染 Markdown" }}</q-tooltip>
        </q-btn>
        <q-btn
          v-if="!management"
          flat
          dense
          round
          size="sm"
          icon="settings"
          aria-label="AI 设置"
          @click="settings = true"
        />
        <q-btn
          v-if="!management && !commandAdapter"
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
          @click="rollbackTask"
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
          @click="handleSubmit"
        >
          <q-tooltip>{{
            streamingResponse ? "停止" : "Enter 发送，Shift+Enter 换行"
          }}</q-tooltip>
        </q-btn>
      </div>
    </div>
  </section>
</template>

<script>
import { defineComponent } from "vue";
import ModelPicker from "./ModelPicker.vue";
import ConversationHistory from "./ConversationHistory.vue";
import AIConfig from "./AIConfig.vue";
import AIChatHistory from "components/ai/AIChatHistory.vue";
import { runManagementAgent } from "js/ai/managementAgent.js";
import { runEditorAgent } from "js/ai/editorAgent.js";
import { aiConversationStore } from "js/aiConversationStore.js";

const { createTimeline } = require("js/aiConversationUtils.js");

const CHANGE_TOOL_NAMES = [
  "replace_code",
  "replace_selection",
  "write_code",
  "update_command_config",
];

export default defineComponent({
  name: "AIAssistantSideBar",
  components: {
    ModelPicker,
    ConversationHistory,
    AIConfig,
    AIChatHistory,
  },
  props: {
    management: Boolean,
    language: {
      type: String,
      default: "",
    },
    editorAdapter: {
      type: Object,
      default: null,
    },
    commandContext: {
      type: Object,
      default: () => ({}),
    },
    commandAdapter: {
      type: Object,
      default: null,
    },
    sessionKey: {
      type: String,
      default: "",
    },
  },
  emits: ["close"],
  data() {
    return {
      prompt: "",
      selectedApi: {},
      settings: false,
      threads: [],
      threadId: "",
      lastActive: 0,
      streamingResponse: false,
      chatHistory: [],
      currentRequest: null,
      renderMd: true,
      suggestions: this.management
        ? [
            { icon: "help_outline", text: "快捷命令能做什么？" },
            { icon: "add", text: "创建一个文本去重命令" },
            { icon: "category", text: "按标签列出我的命令" },
          ]
        : [
            { icon: "add", text: "帮我编写一个脚本" },
            { icon: "code", text: "解释选中的代码" },
            { icon: "bug_report", text: "检查当前脚本的问题" },
          ],
      hasTaskChanges: false,
    };
  },
  computed: {
    scopeKey() {
      return this.sessionKey || "temporary-editor";
    },
  },
  methods: {
    startRequest(text) {
      this.resume();
      if (this.streamingResponse) {
        if (text) this.prompt = [this.prompt, text].filter(Boolean).join("\n");
        return;
      }
      if (text) {
        if (this.chatHistory.length || this.prompt) this.selectThread("");
        this.prompt = text;
      }
      this.$refs.input.focus();
      if (text) this.handleSubmit();
    },
    suggest(text) {
      this.prompt = text;
      this.$refs.input.focus();
    },
    submitOnEnter(event) {
      if (event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      this.handleSubmit();
    },
    async handleSubmit() {
      if (this.streamingResponse) {
        this.stopStreaming();
        return;
      }
      const userPrompt = this.prompt.trim();
      if (!userPrompt) return;
      if (!this.selectedApi?.model) {
        this.$refs.picker.open = true;
        return;
      }

      this.lastActive = Date.now();
      this.editorAdapter?.beginTask();
      this.commandAdapter?.beginTask?.();
      this.hasTaskChanges = false;
      const history = this.chatHistory.slice();
      this.chatHistory.push({ role: "user", content: userPrompt });
      this.prompt = "";
      this.streamingResponse = true;
      const timeline = createTimeline(this.chatHistory);
      const run = this.management ? runManagementAgent : runEditorAgent;
      const response = await run({
        prompt: userPrompt,
        language: this.language,
        history,
        apiConfig: this.selectedApi,
        editorAdapter: this.editorAdapter,
        commandContext: this.commandContext,
        commandAdapter: this.commandAdapter,
        callbacks: {
          onFetch: (controller) => {
            this.currentRequest = controller;
          },
          ...timeline,
          onToolEnd: (event) => {
            timeline.onToolEnd(event);
            if (event.success && CHANGE_TOOL_NAMES.includes(event.name)) {
              this.hasTaskChanges = true;
            }
          },
        },
      }).catch((error) => ({ success: false, error: error.message }));

      this.streamingResponse = false;
      this.currentRequest = null;
      if (response.cancelled) {
        timeline.finish("已停止本次任务。");
      } else if (!response.success) {
        timeline.finish(`Agent 执行失败：${response.error}`);
      } else {
        timeline.finish();
      }
      this.saveChatHistory();
    },
    stopStreaming() {
      this.currentRequest?.abort?.();
    },
    undoLastEdit() {
      const result = this.editorAdapter.undoLastEdit();
      if (result.success) {
        this.chatHistory.push({
          role: "tool",
          toolName: "undo",
          status: "success",
          result,
        });
        this.saveChatHistory();
      }
    },
    rollbackTask() {
      const codeResult = this.editorAdapter.rollbackTask();
      const commandResult = this.commandAdapter?.rollbackTask?.();
      if (!codeResult.success && !commandResult?.success) return;
      this.hasTaskChanges = false;
      this.chatHistory.push({
        role: "tool",
        toolName: "rollback",
        status: "success",
        result: {
          success: true,
          description: "已回滚本次 AI 任务中的代码和命令配置修改",
        },
      });
      this.saveChatHistory();
    },
    refreshThreads() {
      this.threads = aiConversationStore.directory(this.scopeKey).items;
    },
    selectThread(id) {
      if (this.streamingResponse) return;
      if (
        this.prompt ||
        this.threads.find((t) => t.id === this.threadId)?.draft
      )
        this.saveChatHistory();
      aiConversationStore.changeThread(this.scopeKey, id, "select");
      this.loadThread(id);
      this.lastActive = Date.now();
      this.$refs.input.focus();
    },
    loadThread(id) {
      this.threadId = id;
      this.prompt = this.threads.find((t) => t.id === id)?.draft || "";
      this.chatHistory = id ? aiConversationStore.loadConversation(id) : [];
      this.hasTaskChanges = false;
    },
    renameThread(id, title) {
      aiConversationStore.changeThread(this.scopeKey, id, "rename", title);
      this.refreshThreads();
    },
    removeThread(id) {
      aiConversationStore.changeThread(this.scopeKey, id, "delete");
      if (id === this.threadId) this.loadThread("");
      this.refreshThreads();
    },
    saveChatHistory() {
      this.threadId = aiConversationStore.saveThread(
        this.scopeKey,
        this.threadId,
        this.chatHistory,
        this.prompt
      );
      this.lastActive = Date.now();
      this.refreshThreads();
    },
    resume() {
      if (
        !this.streamingResponse &&
        !this.prompt &&
        this.chatHistory.length &&
        Date.now() - this.lastActive >= 1800000
      )
        this.selectThread("");
    },
    openAIAssistantHelp() {
      window.showUb.help("#KUCwm");
    },
  },
  mounted() {
    const { items, active } = aiConversationStore.directory(this.scopeKey);
    this.threads = items;
    const current = items.find((i) => i.id === active);
    this.lastActive = current?.updatedAt || 0;
    this.loadThread(
      current && (current.draft || Date.now() - this.lastActive < 1800000)
        ? active
        : ""
    );
  },
  beforeUnmount() {
    this.currentRequest?.abort?.();
    if (this.streamingResponse || this.prompt) this.saveChatHistory();
  },
});
</script>

<style scoped>
.ai-assistant {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: linear-gradient(
    155deg,
    color-mix(in srgb, var(--q-primary) 6%, transparent),
    transparent 45%
  );
  font-size: 12px;
}
header {
  gap: 6px;
  padding: 6px 8px 6px 12px;
  border-bottom: 1px solid color-mix(in srgb, currentColor 9%, transparent);
}
.welcome {
  flex: 1;
  overflow: auto;
  padding: 12px 18px;
  display: flex;
  flex-direction: column;
  justify-content: safe center;
  align-items: flex-start;
}
.welcome strong {
  padding: 8px;
  font-size: 14px;
}
.welcome button {
  border: none;
  background: none;
  color: inherit;
  opacity: 0.75;
  padding: 7px 8px;
  border-radius: 6px;
  cursor: pointer;
}
.welcome button:hover {
  background: color-mix(in srgb, var(--q-primary) 11%, transparent);
}
.hint {
  margin-left: auto;
  opacity: 0.55;
}
.welcome button:hover {
  opacity: 1;
  background: var(--transparent-bg-color);
}
.welcome i {
  margin-right: 8px;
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

.management {
  overflow: auto;
  background: radial-gradient(
    ellipse at 50% 0%,
    color-mix(in srgb, var(--q-primary) 10%, transparent),
    transparent 67%
  );
}
.management header {
  padding: 6px 14px;
  font-size: 14px;
}
.management .composer,
.management .welcome,
.management .chat-container {
  width: min(620px, 92%);
  margin-inline: auto;
}
.management .composer {
  padding: 10px 14px 12px;
  border-radius: 17px;
  background: color-mix(in srgb, var(--utools-bg-color) 72%, transparent);
  box-shadow: 0 8px 26px #0000000a;
}
.management .composer :deep(textarea) {
  font-size: 14px;
}
.management header :deep(.q-btn) {
  font-size: 12px;
  padding: 4px 8px;
  border-radius: 8px;
}
.management header :deep(.q-icon) {
  font-size: 17px;
}
.recent {
  order: 2;
  margin: 0 auto auto;
  max-width: 86%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  background: none;
  border: 0;
  cursor: pointer;
  color: inherit;
  opacity: 0.72;
}
.recent i {
  margin-right: 6px;
}
.recent:hover {
  color: var(--q-primary);
  opacity: 1;
}
.ai-assistant:not(.management) .composer .row {
  gap: 0;
}
.ai-assistant:not(.management) :deep(.model-picker) {
  flex: 1;
  padding: 2px;
  min-width: 0;
}

.hero {
  text-align: center;
  margin-top: auto;
  padding: 22px 8px 8px;
}
.hero h1 {
  margin: 12px 0 6px;
  font-size: 25px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0;
}
.hero p {
  opacity: 0.68;
  font-size: 13px;
  margin: 0;
}
.landing .welcome {
  order: 1;
  flex: none;
  flex-direction: row;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: auto;
  padding: 8px 0 22px;
}
.landing:has(.recent) .welcome {
  margin-bottom: 0;
}
.landing .welcome button {
  padding: 9px 11px;
  background: var(--transparent-bg-color);
  border-radius: 10px;
  opacity: 0.9;
}
.landing .welcome button:hover {
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
}
.hint {
  margin: 0 0 0 6px !important;
  opacity: 0.5;
}
</style>
