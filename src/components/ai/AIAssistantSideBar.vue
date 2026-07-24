<template>
  <q-card class="ai-assistant">
    <div class="header">
      <div class="row items-center q-gutter-x-xs no-wrap">
        <q-icon name="smart_toy" size="20px" />
        <div class="text-subtitle1">AI 助手</div>
        <q-icon
          name="help"
          size="12px"
          class="cursor-pointer"
          @click="openAIAssistantHelp"
        />
        <AISelector v-model="selectedApi" :dense="true" />
      </div>
      <q-btn icon="close" size="sm" flat dense @click.stop="$emit('close')" />
    </div>

    <AIChatHistory
      :messages="chatHistory"
      :render-md="renderMd"
      @undo-edit="undoLastEdit"
    />

    <div class="input-container q-px-sm q-py-xs">
      <q-input
        v-model="prompt"
        type="textarea"
        borderless
        dense
        autogrow
        autofocus
        :disable="streamingResponse"
        :placeholder="`描述需求，Agent 将直接编辑 ${language} 脚本`"
        @keydown.enter.exact.prevent="handleSubmit"
        @keydown.shift.enter.prevent="prompt += '\n'"
      />
      <div class="row items-center justify-between q-gutter-x-xs">
        <div class="row items-center q-gutter-x-xs">
          <q-btn
            flat
            dense
            size="sm"
            icon="html"
            :color="renderMd ? 'primary' : 'grey'"
            @click="renderMd = !renderMd"
          >
            <q-tooltip>切换 Markdown 渲染</q-tooltip>
          </q-btn>
          <q-btn
            flat
            dense
            size="sm"
            icon="undo"
            :disable="!hasTaskChanges || streamingResponse"
            @click="rollbackTask"
          >
            <q-tooltip>回滚本次 Agent 任务</q-tooltip>
          </q-btn>
          <q-btn
            flat
            dense
            size="sm"
            icon="clear_all"
            :disable="streamingResponse"
            @click="clearHistory"
          >
            <q-tooltip>清空当前脚本的对话</q-tooltip>
          </q-btn>
        </div>
        <q-btn
          flat
          dense
          size="sm"
          :label="streamingResponse ? '停止' : '发送'"
          :disable="!streamingResponse && !prompt.trim()"
          :color="streamingResponse ? 'negative' : 'primary'"
          :icon="streamingResponse ? 'stop' : 'send'"
          @click="handleSubmit"
        >
          <q-tooltip v-if="!streamingResponse">
            Enter 发送，Shift+Enter 换行
          </q-tooltip>
        </q-btn>
      </div>
    </div>
  </q-card>
</template>

<script>
import { defineComponent } from "vue";
import AISelector from "components/ai/AISelector.vue";
import AIChatHistory from "components/ai/AIChatHistory.vue";
import { runEditorAgent } from "js/ai/editorAgent.js";
import { aiConversationStore } from "js/aiConversationStore.js";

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
    code: {
      type: String,
      default: "",
    },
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
      hasTaskChanges: false,
    };
  },
  methods: {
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
      const assistantMessage = {
        role: "assistant",
        content: "",
        streaming: true,
      };
      this.chatHistory.push(
        { role: "user", content: userPrompt },
        assistantMessage
      );
      const reactiveAssistantMessage =
        this.chatHistory[this.chatHistory.length - 1];
      this.prompt = "";
      this.streamingResponse = true;

      const history = this.chatHistory.slice(0, -2);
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
          onStream: (text) => {
            if (text) reactiveAssistantMessage.content += text;
          },
          onToolStart: (event) => {
            const message = {
              role: "tool",
              id: event.id,
              toolName: event.name,
              args: event.args,
              status: "running",
            };
            this.chatHistory.push(message);
          },
          onToolEnd: (event) => {
            const message = this.chatHistory.find(
              (item) => item.role === "tool" && item.id === event.id
            );
            if (message) {
              message.status = event.success ? "success" : "error";
              message.result = event.result;
            }
            if (event.success && CHANGE_TOOL_NAMES.includes(event.name)) {
              this.hasTaskChanges = true;
            }
          },
        },
      });

      reactiveAssistantMessage.streaming = false;
      this.streamingResponse = false;
      this.currentRequest = null;
      if (response.cancelled) {
        reactiveAssistantMessage.content ||= "已停止本次任务。";
      } else if (!response.success) {
        reactiveAssistantMessage.content ||= `Agent 执行失败：${response.error}`;
      } else if (!reactiveAssistantMessage.content.trim()) {
        reactiveAssistantMessage.content = this.hasTaskChanges
          ? "代码修改已完成。"
          : "任务已完成，代码无需修改。";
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
    this.saveChatHistory();
  },
});
</script>

<style scoped>
.ai-assistant {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 5px;
}

.body--dark .ai-assistant {
  background-color: #1e1e1e;
  box-shadow: 0 0 10px 0 rgba(0, 0, 0, 0.5);
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 8px;
  border-bottom: 1px solid var(--border-color);
}

.input-container {
  flex-shrink: 0;
  background: var(--utools-bg-color);
  border-radius: 4px;
}

.input-container :deep(textarea) {
  max-height: 120px;
  overflow-y: auto;
  font-size: 13px;
  padding: 2px 4px !important;
}
</style>
