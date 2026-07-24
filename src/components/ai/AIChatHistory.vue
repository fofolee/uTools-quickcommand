<template>
  <q-scroll-area
    ref="scrollArea"
    class="chat-container"
    :vertical-thumb-style="{ width: '5px' }"
  >
    <div class="chat-history">
      <div
        v-for="(message, index) in messages"
        :key="message.id || index"
        :class="['chat-message-wrapper', message.role]"
      >
        <div v-if="message.role === 'tool'" class="tool-card">
          <div class="tool-header">
            <q-icon
              :name="getToolIcon(message)"
              :color="getToolColor(message)"
              size="16px"
            />
            <div class="tool-content">
              <div class="tool-title">{{ getToolTitle(message) }}</div>
              <div v-if="getToolSummary(message)" class="tool-summary">
                {{ getToolSummary(message) }}
              </div>
            </div>
            <q-spinner v-if="message.status === 'running'" size="14px" />
            <q-btn
              v-else-if="isUndoableEdit(message)"
              flat
              dense
              round
              size="xs"
              icon="undo"
              @click="$emit('undo-edit', message)"
            >
              <q-tooltip>撤销最近一次 AI 修改</q-tooltip>
            </q-btn>
          </div>

          <CodeDiffViewer
            v-if="hasDiff(message)"
            class="tool-diff"
            :old-text="getDiff(message).oldText"
            :new-text="getDiff(message).newText"
            :max-lines="14"
          />
        </div>

        <div v-else :class="['chat-message', message.role]">
          <template v-if="message.role === 'user'">
            <div
              class="message-content pre-text"
              v-text="getVisibleUserContent(message, index)"
            />
            <q-btn
              v-if="isLongUserMessage(message)"
              flat
              dense
              no-caps
              size="xs"
              :icon-right="isExpanded(message, index) ? 'expand_less' : 'expand_more'"
              :label="isExpanded(message, index) ? '收起' : '展开完整提问'"
              class="expand-btn"
              @click="toggleExpanded(message, index)"
            />
          </template>
          <div
            v-else-if="renderMd"
            class="message-content markdown"
            v-html="getAssistantMsg(message.content)"
            @click="handleContentClick"
          />
          <div
            v-else
            class="message-content pre-text"
            v-text="message.content"
          />
          <q-spinner-dots
            v-if="message.role === 'assistant' && message.streaming"
            color="primary"
            size="18px"
          />
        </div>
      </div>
    </div>
  </q-scroll-area>
</template>

<script>
import { defineComponent } from "vue";
import CodeDiffViewer from "components/common/CodeDiffViewer.vue";

const toolLabels = {
  read_code: "读取最新代码",
  replace_code: "局部修改代码",
  replace_selection: "修改选中代码",
  write_code: "生成完整脚本",
  update_command_config: "更新命令配置",
  get_diagnostics: "检查语法诊断",
  undo: "撤销 AI 修改",
  rollback: "回滚本次任务",
};

export default defineComponent({
  name: "AIChatHistory",
  components: {
    CodeDiffViewer,
  },
  props: {
    messages: {
      type: Array,
      default: () => [],
    },
    renderMd: {
      type: Boolean,
      default: true,
    },
  },
  emits: ["undo-edit"],
  data() {
    return {
      expandedItems: {},
    };
  },
  methods: {
    scrollToBottom() {
      this.$nextTick(() => {
        const scrollArea = this.$refs.scrollArea;
        if (!scrollArea) return;
        const target = scrollArea.getScrollTarget();
        scrollArea.setScrollPosition("vertical", target.scrollHeight, 200);
      });
    },
    getAssistantMsg(content) {
      return window.aiResponseParser(content || "");
    },
    getToolTitle(message) {
      return toolLabels[message.toolName] || message.toolName || "Agent 工具";
    },
    getToolIcon(message) {
      if (message.status === "error") return "error_outline";
      if (message.status === "running") return "pending";
      if (message.toolName === "get_diagnostics") return "fact_check";
      if (message.toolName === "update_command_config") return "tune";
      if (["undo", "rollback"].includes(message.toolName)) return "undo";
      if (
        ["replace_code", "replace_selection", "write_code"].includes(
          message.toolName
        )
      ) {
        return "auto_fix_high";
      }
      return "visibility";
    },
    getToolColor(message) {
      if (message.status === "error") return "negative";
      if (message.status === "running") return "primary";
      return "positive";
    },
    getToolSummary(message) {
      if (message.status === "running") return "执行中…";
      if (message.status === "error") {
        return message.result?.error || "工具执行失败";
      }
      if (message.toolName === "get_diagnostics") {
        const count = message.result?.diagnostics?.length || 0;
        return count ? `发现 ${count} 条诊断信息` : "未发现语法问题";
      }
      return message.result?.description || "";
    },
    getItemKey(message, index) {
      return message.id || `${message.role}-${index}`;
    },
    isExpanded(message, index) {
      return Boolean(this.expandedItems[this.getItemKey(message, index)]);
    },
    toggleExpanded(message, index) {
      const key = this.getItemKey(message, index);
      this.expandedItems[key] = !this.expandedItems[key];
    },
    isLongUserMessage(message) {
      const content = message.content || "";
      return content.length > 300 || content.split("\n").length > 6;
    },
    getVisibleUserContent(message, index) {
      const content = message.content || "";
      if (
        !this.isLongUserMessage(message) ||
        this.isExpanded(message, index)
      ) {
        return content;
      }
      const lines = content.split("\n").slice(0, 6).join("\n");
      const preview = lines.slice(0, 300).trimEnd();
      return `${preview}\n…`;
    },
    getDiff(message) {
      if (!this.isEditMessage(message) || message.status !== "success") {
        return null;
      }
      if (message.toolName === "replace_code") {
        return {
          oldText: message.args?.old_text || "",
          newText: message.args?.new_text || "",
        };
      }
      if (message.toolName === "replace_selection") {
        return {
          oldText: message.args?.selected_text || "",
          newText: message.args?.new_text || "",
        };
      }
      if (message.toolName === "write_code") {
        return {
          oldText: "",
          newText: message.args?.code || "",
        };
      }
      return null;
    },
    hasDiff(message) {
      return Boolean(this.getDiff(message));
    },
    isEditMessage(message) {
      return ["replace_code", "replace_selection", "write_code"].includes(
        message.toolName
      );
    },
    isUndoableEdit(message) {
      return (
        message.status === "success" &&
        !message.persisted &&
        this.isEditMessage(message)
      );
    },
    handleContentClick(event) {
      const link = event.target.closest("a");
      if (!link?.href) return;
      event.preventDefault();
      window.utools.shellOpenExternal(link.href);
    },
  },
  watch: {
    messages: {
      handler() {
        this.scrollToBottom();
      },
      deep: true,
    },
  },
});
</script>

<style scoped>
.chat-container {
  flex: 1;
  overflow: hidden;
}

.chat-container :deep(.q-scrollarea__content) {
  width: 100%;
}

.chat-history {
  min-height: 100%;
  display: flex;
  flex-direction: column;
}

.chat-message-wrapper {
  padding: 6px 8px;
  border-bottom: 1px solid var(--border-color);
}

.chat-message-wrapper.user {
  color: var(--q-primary);
  background: rgba(127, 127, 127, 0.05);
}

.message-content {
  font-size: 12px;
  line-height: 1.5;
}

.message-content.pre-text {
  word-break: break-word;
  white-space: pre-wrap;
}

.message-content :deep(pre) {
  margin: 4px 0;
  border-radius: 4px;
  padding: 6px 8px;
  max-width: 100%;
  overflow-x: auto;
}

.message-content :deep(a) {
  color: var(--q-primary);
  text-decoration: none;
}

.message-content :deep(think) {
  display: block;
  color: #8b8b8b;
  border-left: 3px solid #8b8b8b;
  padding-left: 8px;
  margin-bottom: 5px;
}

.tool-card {
  display: flex;
  flex-direction: column;
  min-height: 30px;
  padding: 5px 7px;
  border: 1px solid var(--border-color);
  border-radius: 5px;
  background: rgba(127, 127, 127, 0.06);
}

.tool-header {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 7px;
}

.tool-content {
  flex: 1;
  min-width: 0;
}

.tool-title {
  font-size: 12px;
  font-weight: 500;
}

.tool-summary {
  margin-top: 1px;
  color: #888;
  font-size: 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.expand-btn {
  align-self: flex-start;
  margin-top: 3px;
  color: var(--q-primary);
  font-size: 10px;
}

.tool-diff {
  margin-top: 5px;
}
</style>
