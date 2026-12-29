<template>
  <q-scroll-area
    ref="scrollArea"
    class="chat-container"
    :vertical-thumb-style="{ width: '5px' }"
  >
    <div class="chat-history">
      <div
        v-for="(message, index) in messages"
        :key="index"
        :class="['chat-message-wrapper', message.role]"
      >
        <div v-if="message.role === 'tool'" class="tool-card">
          <div class="row items-center no-wrap">
            <button
              class="tool-header"
              :aria-expanded="isExpanded(message, index)"
              @click="toggleExpanded(message, index)"
            >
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
              <q-icon
                :name="
                  isExpanded(message, index) ? 'expand_less' : 'expand_more'
                "
              />
            </button>
            <q-btn
              v-if="!streaming && index === undoIndex"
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

          <div v-if="isExpanded(message, index)" class="tool-details">
            <strong>{{ message.toolName }}</strong>
            <template v-if="message.args">
              <div>参数</div>
              <pre>{{ formatData(message.args) }}</pre>
            </template>
            <div>
              {{
                message.persisted
                  ? "历史摘要（完整结果仅本次会话可见）"
                  : "调用结果"
              }}
            </div>
            <pre>{{ formatData(message.result) || "等待返回…" }}</pre>
          </div>
          <CreatedCommand
            v-if="management && ['qc_create_command','qc_create_flow_command'].includes(message.toolName) && message.status === 'success' && message.result?.code"
            :code="message.result.code"
            @action="$emit('command-changed', $event)"
          />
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
            <div v-for="(name, i) in message.fileNames" :key="i" class="ellipsis text-caption" :title="name">
              <q-icon name="description" /> {{ name }}
            </div>
            <div v-if="message.images?.length" class="row q-gutter-xs q-mb-xs">
              <img v-for="(image,i) in message.images" :key="i" :src="image" alt="已发送图片" style="max-width:120px;max-height:92px;border-radius:8px"/>
            </div>
            <small v-else-if="message.imageCount">{{ message.imageCount }} 张图片 · 未保存原图</small>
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
              :icon-right="
                isExpanded(message, index) ? 'expand_less' : 'expand_more'
              "
              :label="isExpanded(message, index) ? '收起' : '展开完整提问'"
              class="expand-btn"
              @click="toggleExpanded(message, index)"
            />
            <TaskStatus v-if="message.task && index < messages.findLastIndex(m=>m.role==='user')" :task="message.task"/>
          </template>
          <AssistantReply v-else :content="message.content" :render-md="renderMd" />
        </div>
      </div>
      <div v-if="streaming" class="q-px-sm">
        <q-spinner-dots color="primary" size="18px" />
      </div>
    </div>
  </q-scroll-area>
</template>

<script>
import { defineComponent } from "vue";
import CodeDiffViewer from "components/common/CodeDiffViewer.vue";
import CreatedCommand from "./chat/CreatedCommand.vue";
import TaskStatus from "./chat/TaskStatus.vue";
import AssistantReply from "./chat/AssistantReply.vue";

const {formatTaskDuration}=require("js/aiConversationUtils.js");
const isRun = (name) => ["qc_run_command", "run_current_command", "run_snippet", "run_canvas"].includes(name);
const toolLabels = {
  update_plan: "更新任务计划",
  read_script_draft: "读取脚本草稿",
  read_artifact: "读取暂存结果",
  run_canvas: "运行编排草稿",
  run_snippet: "执行代码片段",
  run_current_command: "运行当前草稿",
  qc_list_commands: "查询命令",
  qc_get_command: "读取命令",
  qc_create_command: "创建脚本命令",
  qc_create_flow_command: "创建编排命令",
  query_nodes: "查询节点库",
  read_canvas: "读取画布",
  edit_canvas: "编辑流程草稿",
  qc_update_command: "更新命令",
  qc_delete_command: "删除命令",
  qc_get_versions: "查询历史版本",
  qc_restore_version: "恢复版本",
  qc_api: "查阅 API",
  qc_get_environment: "读取运行环境",
  qc_script_guide: "读取脚本编写指南",
  qc_run_command: "运行命令",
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
    CreatedCommand,
    AssistantReply,
    TaskStatus,
  },
  props: {
    messages: {
      type: Array,
      default: () => [],
    },
    streaming: Boolean,
    management: Boolean,
    renderMd: {
      type: Boolean,
      default: true,
    },
  },
  emits: ["undo-edit", "command-changed"],
  data() {
    return {
      expandedItems: {},
    };
  },
  computed: {
    undoIndex() {
      for (let i = this.messages.length - 1; i >= 0; i--) {
        const message = this.messages[i];
        if (message.role !== "tool") continue;
        if (["rollback", "undo"].includes(message.toolName)) break;
        if (this.isUndoableEdit(message)) return i;
      }
      return -1;
    },
    lastUpdate() {
      const m = this.messages[this.messages.length - 1];
      return [this.messages.length, m?.content, m?.status, this.streaming];
    },
  },
  mounted() {
    this.scrollToBottom();
  },
  methods: {
    formatData(value) {
      return typeof value === "string" ? value : JSON.stringify(value, null, 2);
    },
    scrollToBottom() {
      this.$nextTick(() => {
        const scrollArea = this.$refs.scrollArea;
        if (!scrollArea) return;
        const target = scrollArea.getScrollTarget();
        scrollArea.setScrollPosition("vertical", target.scrollHeight, 0);
      });
    },
    getToolTitle(message) {
      if (isRun(message.toolName) && message.args?.validateOnly)
        return "校验草稿";
      return toolLabels[message.toolName] || message.toolName || "Agent 工具";
    },
    getToolIcon(message) {
      if (message.status === "error") return "error_outline";
      if (message.status === "running") return "pending";
      if (isRun(message.toolName)) return "play_arrow";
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
      if (isRun(message.toolName) && message.result?.durationMs != null)
        return `耗时 ${formatTaskDuration(message.result.durationMs,true)}`;
      return message.result?.description || "";
    },
    getItemKey(message, index) {
      return `${message.role}-${index}`;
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
      if (!this.isLongUserMessage(message) || this.isExpanded(message, index)) {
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
  },
  watch: {
    lastUpdate() {
      const el = this.$refs.scrollArea?.getScrollTarget();
      if (el && el.scrollHeight - el.clientHeight - el.scrollTop < 40)
        this.scrollToBottom();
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
  padding: 4px 12px;
  overflow-wrap: anywhere;
}

.chat-message-wrapper.user {
  margin: 12px 10px 6px 24px;
  padding: 8px 11px;
  border-radius: 12px 12px 3px 12px;
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
}

.message-content {
  font-size: 12px;
  line-height: 1.65;
  user-select: text;
}
.message-content :deep(p) {
  margin: 3px 0;
}
.tool-details {
  font-size: 11px;
  margin-top: 6px;
  user-select: text;
}
.tool-details pre {
  max-height: 190px;
  padding: 8px;
  margin: 3px 0 6px;
  background: var(--ai-code);
  border-radius: 5px;
  white-space: pre-wrap;
  overflow: auto;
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

.tool-card {
  display: flex;
  flex-direction: column;
  min-height: 30px;
  padding: 5px 7px;
  border: 1px solid var(--border-color);
  border-radius: 5px;
  background: var(--ai-surface);
}

.tool-header {
  flex: 1;
  min-width: 0;
  border: 0;
  padding: 0;
  text-align: left;
  color: inherit;
  background: none;
  cursor: pointer;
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
  opacity: 0.72;
  font-size: 11px;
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
