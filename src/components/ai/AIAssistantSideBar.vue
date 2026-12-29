<template>
  <section class="ai-assistant" :class="{ management, chatting: chatHistory.length > 0 }">
    <AIChatHistory
      :key="threadId"
      v-if="chatHistory.length"
      :messages="chatHistory"
      :management="management"
      @command-changed="$emit('command-changed', $event)"
      :streaming="streamingResponse"
      :render-md="renderMd"
      @undo-edit="undoLastEdit"
    />

    <AssistantWelcome
      v-else
      :management="management"
      :canvas="!!canvasAdapter"
      :recent="recentConversation"
      @select="selectThread"
      @suggest="suggest"
    />
    <div v-if="progress" role="status" class="q-px-md q-py-xs text-caption text-primary">{{ progress }}</div>
    <TaskStatus v-if="activeTask" :task="activeTask" />
    <ContextStatus v-if="chatHistory.length"
      :usage="contextUsage" :summary="contextSummary" />
    <RunApproval ref="approval" :mode="$root.nativeProfile.mcpPermissions?.run" />
    <ChatComposer
      ref="composer"
      v-model:prompt="prompt"
      v-model:selected-api="selectedApi"
      v-model:render-md="renderMd"
      :management="management"
      :canvas="!!canvasAdapter"
      :threads="threads"
      :thread-id="threadId"
      :streaming-response="streamingResponse"
      :has-messages="!!chatHistory.length"
      :closable="!management && !commandAdapter && !canvasAdapter"
      :has-task-changes="hasTaskChanges"
      @select="selectThread"
      @rename="renameThread"
      @remove="removeThread"
      @submit="handleSubmit"
      @rollback="rollbackTask"
      @close="$emit('close')"
    />
  </section>
</template>
<script>
import { defineComponent } from "vue";
import TaskStatus from "./chat/TaskStatus.vue";
import ContextStatus from "./chat/ContextStatus.vue";
const { checkpointContext } = require("js/aiConversationUtils.js");
import RunApproval from "./chat/RunApproval.vue";
import ChatComposer from "./chat/ChatComposer.vue";
import AssistantWelcome from "./chat/AssistantWelcome.vue";
import AIChatHistory from "components/ai/AIChatHistory.vue";
import { attachDocuments } from "js/ai/chatFiles";
import { runManagementAgent } from "js/ai/managementAgent.js";
import { runCanvasAgent } from "js/ai/canvasAgent";
import { runEditorAgent } from "js/ai/editorAgent.js";
import { getUniqueId } from "js/common/uuid";
import { aiConversationStore } from "js/aiConversationStore.js";

const localAgent = require("js/ai/localAgent");
const { createTimeline } = require("js/aiConversationUtils.js");

const SESSION_IDLE_MS = 30 * 60 * 1000;
const CHANGE_TOOL_NAMES = [
  "replace_code",
  "replace_selection",
  "write_code",
  "update_command_config",
];

export default defineComponent({
  name: "AIAssistantSideBar",
  components: {
    RunApproval,
    ChatComposer,
    AssistantWelcome,
    AIChatHistory,
    ContextStatus,
    TaskStatus,
  },
  props: {
    management: Boolean,
    canvasAdapter: Object,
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
  emits: ["close", "command-changed", "threads"],
  data() {
    return {
      prompt: "",
      progress: "",
      contextUsage: null,
      selectedApi: {},

      threads: [],
      threadId: "",
      lastActive: 0,
      streamingResponse: false,
      chatHistory: [],
      currentRequest: null,
      renderMd: true,
      hasTaskChanges: false,
    };
  },
  computed: {
    activeTask() {
      return this.chatHistory.findLast(m=>m.role==="user")?.task;
    },
    contextSummary() {
      return this.chatHistory.findLast(m => m.contextSummary)?.contextSummary || "";
    },
    recentConversation() {
      return this.management ? aiConversationStore.recentConversations(this.threads, 1)[0] : null;
    },
    scopeKey() {
      return this.sessionKey || "temporary-editor";
    },
  },
  methods: {
    activate() {
      this.resume();
      if (!this.streamingResponse) this.$refs.composer.focus();
    },
    startFromHome({ prompt, thread, send, accepted }) {
      if (this.streamingResponse || this.$refs.composer.hasAttachments) {
        quickcommand.showMessageBox("请先完成当前对话或处理已添加的附件");
        return;
      }
      if (thread && thread === this.threadId) return;
      this.selectThread(thread || "");
      if (!prompt) return;
      this.suggest(prompt);
      accepted?.();
      if (send) this.handleSubmit();
    },
    suggest(text) {
      this.prompt = text;
      this.$refs.composer.focus();
    },
    async handleSubmit(images = [], documents = []) {
      if (this.streamingResponse) {
        this.stopStreaming();
        return;
      }
      const userPrompt =
        this.prompt.trim() || (images.length || documents.length ? "请分析附件" : "");
      if (!userPrompt) return;
      if (!this.selectedApi?.model) {
        this.$refs.composer.openModels();
        return;
      }

      this.lastActive = Date.now();
      this.editorAdapter?.beginTask();
      this.commandAdapter?.beginTask?.();
      this.hasTaskChanges = false;
      const history = this.chatHistory.slice();
      this.chatHistory.push({
        role: "user",
        turnKey: getUniqueId(),
        content: userPrompt,
        images,
        imageCount: images.length,
        fileNames: documents.map((file) => file.name),
      });
      const owner = this.chatHistory.at(-1);
      this.$refs.composer.reset();
      this.prompt = "";
      this.streamingResponse = true;
      this.progress = "";
      // 在首个模型请求前固定对话 ID，确保中途退出也能找到本机检查点。
      try {
        this.saveChatHistory();
      } catch {
        this.streamingResponse = false;
        this.chatHistory.pop();
        this.prompt = userPrompt;
        this.$q.notify({type:"warning",message:"对话保存失败，请检查存储空间"});
        return;
      }
      const session = this.threadId;
      const timeline = createTimeline(this.chatHistory);
      // 首页对话只在打开画布工具后读草稿，不把节点配置附加到普通脚本请求。
      let homeId = this.threadId;
      const homeDraft = this.management ? {
        pending: aiConversationStore.hasCanvas(homeId),
        readScript: () => aiConversationStore.loadScript(homeId),
        saveScript: (command) => {
          try {
            if (!homeId) {
              this.saveChatHistory();
              homeId = this.threadId;
            }
            aiConversationStore.saveScript(homeId, command);
            this.progress = command
              ? "脚本草稿已保存在本机，可在本对话继续"
              : "";
          } catch {
            this.progress = command
              ? "脚本草稿未能保存在本机，请勿关闭对话"
              : "本机脚本草稿清理失败";
          }
        },
        read: () => homeId ? aiConversationStore.loadCanvas(homeId)?.flows : undefined,
        preview: (flows) => {
          if (!homeId) {
            this.saveChatHistory();
            homeId = this.threadId;
          }
          aiConversationStore.saveCanvas(homeId, {flows, history:[]});
          if (!this.progress.includes("仅余")) this.progress = "编排草稿已保存在本机，可在本对话继续";
        },
        clear: () => {
          this.progress = "";
          try { aiConversationStore.saveCanvas(homeId, null); }
          catch { this.progress = "已创建命令，本机旧草稿清理失败"; }
        },
      } : undefined;
      const run = this.canvasAdapter ? runCanvasAgent : this.management ? runManagementAgent : runEditorAgent;
      const response = await run({
        prompt: attachDocuments(userPrompt, documents),
        images,
        language: this.language,
        history,
        homeDraft,
        apiConfig: this.selectedApi,
        editorAdapter: this.editorAdapter,
        canvasAdapter: this.canvasAdapter,
        commandContext: this.commandContext,
        commandAdapter: this.commandAdapter,
        approve: (args) => this.$refs.approval?.ask(args),
        callbacks: {
          onFetch: (controller) => {
            this.currentRequest = controller;
          },
          ...timeline,
          taskPrompt: userPrompt,
          artifactStore: localAgent.artifacts(session),
          onTask: task => {
            owner.task = task;
            localAgent.checkpoint(session, owner);
          },
          onContext: (event) => {
            this.contextUsage = event;
            if (event.state !== "compressed") return;
            checkpointContext(this.chatHistory, event);
            try {
              this.saveChatHistory();
              if (this.management) homeId = this.threadId;
            } catch {
              this.$q.notify({type:"warning", message:"摘要仅在本次会话有效，对话保存失败"});
            }
          },
          onProgress: (message) => { this.progress = message; },
          onToolEnd: (event) => {
            timeline.onToolEnd(event);
            if ((this.canvasAdapter || this.management) && event.success && event.name === "edit_canvas") {
              // 保存记录出错时也不能让模型重放已经成功的编辑。
              try {
                this.saveChatHistory();
                this.canvasAdapter?.checkpoint(this.threadId);
              } catch {
                this.$q.notify({ type: "warning", message: "对话保存失败，请先应用并保存画布" });
              }
            }
            if (event.success && CHANGE_TOOL_NAMES.includes(event.name)) {
              this.hasTaskChanges = true;
            }
          },
        },
      }).catch((error) => ({ success: false, error: error.message }));

      this.streamingResponse = false;
      this.currentRequest = null;
      if (/仅余|正在收尾|稍后重试/.test(this.progress)) this.progress = "";
      if (response.cancelled) {
        if (this.contextUsage?.state === "compressing") this.contextUsage = null;
        timeline.finish("已停止本次任务。");
      } else if (!response.success) {
        timeline.finish(`Agent 执行失败：${response.error}`);
      } else {
        timeline.finish(response.stalled ? "连续尝试未取得进展，已暂停。" : response.reachedMaxSteps ? "已达到本轮步骤上限，可在本对话继续。" : undefined);
      }
      this.saveChatHistory();
      if (owner.task?.status === "finished") localAgent.finish(session, owner.turnKey);
    },
    stopStreaming() {
      this.$refs.approval.reset();
      this.currentRequest?.abort?.();
      this.canvasAdapter?.stopRun?.();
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
      if (this.management) this.$emit("threads", this.threads);
    },
    selectThread(id) {
      if (this.streamingResponse) return;
      if (
        this.prompt ||
        this.threads.find((t) => t.id === this.threadId)?.draft
      )
        this.saveChatHistory();
      aiConversationStore.changeThread(this.scopeKey, id, "select");
      if (this.management) this.refreshThreads();
      this.loadThread(id, !id);
      this.lastActive = Date.now();
      this.$refs.composer.focus();
    },
    loadThread(id, fresh = false) {
      this.$refs.approval?.reset();
      this.$refs.composer?.reset();
      this.contextUsage = null;
      this.threadId = id;
      this.progress = "";
      if (this.management) {
        const drafts = [];
        if (aiConversationStore.loadScript(id)) drafts.push("脚本");
        if (aiConversationStore.hasCanvas(id)) drafts.push("编排");
        if (drafts.length)
          this.progress = "已找到本机" + drafts.join("和") + "草稿，可继续编辑";
      }
      this.canvasAdapter?.restore(id, fresh);
      this.prompt = this.threads.find((t) => t.id === id)?.draft || "";
      this.chatHistory = id ? aiConversationStore.loadConversation(id) : [];
      this.hasTaskChanges = false;
    },
    renameThread(id, title) {
      aiConversationStore.changeThread(this.scopeKey, id, "rename", title);
      this.refreshThreads();
    },
    cacheCleared({ detail: groups }) {
      if (groups.includes("drafts") && this.management && this.progress.includes("草稿"))
        this.progress = "";
      if (groups.includes("traces")) {
        for (const m of this.chatHistory) {
          if (m.task?.traceStored) m.task.stats.trace = [];
          if (m.detailKey) {
            delete m.args;
            delete m.result.diagnostics;
          }
        }
      }
    },
    removeThread(id) {
      try {
        aiConversationStore.changeThread(this.scopeKey, id, "delete");
      } catch {
        this.$q.notify({ type: "warning", message: "删除未完成，请检查本机存储权限后重试" });
        return;
      }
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
      this.canvasAdapter?.select(this.threadId);
      this.lastActive = Date.now();
      this.refreshThreads();
    },
    resume() {
      if (
        !this.streamingResponse &&
        !this.prompt && !this.$refs.composer?.hasAttachments &&
        this.chatHistory.length &&
        Date.now() - this.lastActive >= SESSION_IDLE_MS
      )
        this.selectThread("");
    },
  },
  watch: {
    selectedApi() { this.contextUsage = null; },
    streamingResponse(value) { this.canvasAdapter?.busy(value); },
    scopeKey(key, oldKey) {
      this.$refs.approval?.reset();
      this.refreshThreads();
      if (this.threadId === oldKey)
        this.threadId = aiConversationStore.directory(key).active;
    },
  },
  mounted() {
    window.addEventListener("qc-agent-cleared", this.cacheCleared);
    localAgent.maintain();
    const { items, active } = aiConversationStore.directory(this.scopeKey);
    this.threads = items;
    const current = items.find((i) => i.id === active);
    this.lastActive = current?.updatedAt || 0;
    const recent = current && (current.draft || Date.now() - this.lastActive < SESSION_IDLE_MS);
    this.loadThread(
      this.canvasAdapter ? this.canvasAdapter.initialThread(active) : recent ? active : ""
    );
  },
  beforeUnmount() {
    window.removeEventListener("qc-agent-cleared", this.cacheCleared);
    this.currentRequest?.abort?.();
    if (this.streamingResponse || this.prompt) this.saveChatHistory();
  },
});
</script>

<style scoped>
.ai-assistant {
  --border-color: color-mix(in srgb, currentColor 12%, transparent);
  --ai-surface: color-mix(in srgb, var(--q-primary) 6%, transparent);
  --ai-code: color-mix(in srgb, var(--q-primary) 10%, transparent);
  --ai-ink: color-mix(in srgb, currentColor 74%, var(--q-primary));
  height: 100%;
  display: flex;
  flex-direction: column;
  font-size: 12px;
}
.ai-assistant:not(.management) {
  background: linear-gradient(
    155deg,
    color-mix(in srgb, var(--q-primary) 6%, transparent),
    transparent 45%
  );
}
.management {
  overflow: auto;
}

.management:not(.chatting) {
  font-size: clamp(12px, min(1vw + 4px, 1vh + 6px), 15px);
  --chat-width: min(52em, 92%);
  --prompt-size: clamp(14px, min(1vw + 6px, 1vh + 8px), 17px);
  justify-content: safe center;
}
.management:not(.chatting) > * {
  flex: none;
}
.management:not(.chatting)::after {
  content: "";
  order: 3;
  flex: 0 1 clamp(var(--search-bar-offset, 0px), 16vh - 80px, 6vh);
}
.management.chatting {
  --chat-width: calc(100% - 24px);
}
.management .chat-container {
  width: 100%;
  margin-inline: auto;
  padding-top: 8px;
}
</style>
