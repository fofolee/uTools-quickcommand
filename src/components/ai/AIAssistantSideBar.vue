<template>
  <section class="ai-assistant">
    <header class="row items-center no-wrap">
      <q-icon name="auto_awesome" color="primary" size="16px" />
      <strong>Agent</strong>
      <span class="ellipsis col">{{ commandContext.name || language }}</span>
      <q-btn
        flat
        dense
        round
        size="sm"
        icon="help_outline"
        aria-label="帮助"
        @click="openAIAssistantHelp"
      />
      <q-btn
        flat
        dense
        round
        size="sm"
        icon="close"
        aria-label="切换到 IDE"
        @click="$emit('close')"
      />
    </header>

    <AIChatHistory
      v-if="chatHistory.length"
      :messages="chatHistory"
      :streaming="streamingResponse"
      :render-md="renderMd"
      @undo-edit="undoLastEdit"
    />
    <div v-else class="welcome">
      <strong>想对当前脚本做什么？</strong>
      <button
        v-for="item in suggestions"
        :key="item.text"
        @click="suggest(item.text)"
      >
        <q-icon :name="item.icon" size="16px" />{{ item.text }}
      </button>
    </div>

    <div class="composer">
      <q-input
        ref="input"
        v-model="prompt"
        type="textarea"
        borderless
        dense
        autogrow
        :disable="streamingResponse"
        placeholder="描述需求，或询问选中的代码…"
        @keydown.enter.exact="submitOnEnter"
      />
      <div class="row items-center no-wrap">
        <AISelector v-model="selectedApi" dense />
        <q-btn
          flat
          dense
          round
          size="sm"
          icon="more_horiz"
          aria-label="对话设置"
        >
          <q-menu auto-close>
            <q-list dense>
              <q-item clickable @click="renderMd = !renderMd">
                <q-item-section>{{
                  renderMd ? "查看原文" : "渲染 Markdown"
                }}</q-item-section>
              </q-item>
              <q-item
                clickable
                :disable="streamingResponse"
                @click="clearHistory"
              >
                <q-item-section>清空当前对话</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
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
import AISelector from "components/ai/AISelector.vue";
import AIChatHistory from "components/ai/AIChatHistory.vue";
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
    AISelector,
    AIChatHistory,
  },
  props: {
    language: {
      type: String,
      default: "",
    },
    editorAdapter: {
      type: Object,
      required: true,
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
      streamingResponse: false,
      chatHistory: [],
      currentRequest: null,
      renderMd: true,
      suggestions: [
        { icon: "add", text: "帮我编写一个脚本" },
        { icon: "code", text: "解释选中的代码" },
        { icon: "bug_report", text: "检查当前脚本的问题" },
      ],
      hasTaskChanges: false,
    };
  },
  methods: {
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
        window.quickcommand.showMessageBox("请先选择并配置 AI 模型", "warning");
        return;
      }

      this.editorAdapter.beginTask();
      this.commandAdapter?.beginTask?.();
      this.hasTaskChanges = false;
      const history = this.chatHistory.slice();
      this.chatHistory.push({ role: "user", content: userPrompt });
      this.prompt = "";
      this.streamingResponse = true;
      const timeline = createTimeline(this.chatHistory);
      const response = await runEditorAgent({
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
    clearHistory() {
      this.chatHistory = [];
      aiConversationStore.clearConversation(
        this.sessionKey || "temporary-editor"
      );
    },
    saveChatHistory() {
      aiConversationStore.saveConversation(
        this.sessionKey || "temporary-editor",
        this.chatHistory
      );
    },
    loadChatHistory() {
      this.chatHistory = aiConversationStore.loadConversation(
        this.sessionKey || "temporary-editor"
      );
    },
    openAIAssistantHelp() {
      window.showUb.help("#KUCwm");
    },
  },
  mounted() {
    this.loadChatHistory();
  },
  beforeUnmount() {
    this.currentRequest?.abort?.();
    if (this.streamingResponse) this.saveChatHistory();
  },
});
</script>

<style scoped>
.ai-assistant {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: color-mix(in srgb, var(--utools-bg-color) 88%, transparent);
  font-size: 12px;
}
header {
  gap: 6px;
  padding: 6px 8px 6px 12px;
  border-bottom: 1px solid var(--border-color);
}
header span {
  opacity: 0.6;
  margin-left: 4px;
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
  background: var(--transparent-bg-color);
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
</style>
