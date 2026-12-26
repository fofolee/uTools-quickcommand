<template>
  <div class="command-editor">
    <CommandConfig
      v-if="!isRunCodePage"
      v-model="commandManager.state.currentCommand"
      :can-save="canCommandSave"
      @action="handleAction"
    />
    <div class="command-editor-header">
      <!-- 语言选择器及相关配置 -->
      <CommandLanguage
        v-model="commandManager.state.currentCommand"
        @action="handleAction"
      />

      <!-- 操作按钮 -->
      <CommandActions
        ref="editorActions"
        :command-code="agentSessionKey"
        :current-content="currentCommand.cmd || ''"
        :current-program="currentCommand.program"
        :show-controls="isRunCodePage"
        :can-command-save="canCommandSave"
        @action="handleAction"
      />
      <div class="mode-switch" role="group" aria-label="编辑模式">
        <q-btn
          v-for="mode in ['Agent', 'IDE']"
          :key="mode"
          flat dense no-caps
          :label="mode"
          :aria-pressed="agentMode === (mode === 'Agent')"
          @click="agentMode = mode === 'Agent'"
        />
      </div>
    </div>

    <!-- 编辑器 -->
    <CodeEditor
      v-model="commandManager.state.currentCommand.cmd"
      v-model:cursor-position="
        commandManager.state.currentCommand.cursorPosition
      "
      :language="getLanguage()"
      :command-context="agentCommandContext"
      :command-adapter="agentCommandAdapter"
      :session-key="agentSessionKey"
      @saveHistory="saveToHistory"
      v-model:agent-mode="agentMode"
      placeholder="在这里编写脚本，点击运行查看结果"
      class="codeEditor"
      ref="editor"
    />
  </div>

  <!-- 可视化编排 -->
  <q-dialog v-model="showComposer" maximized>
    <CommandComposer
      ref="composer"
      v-model="composerInfo"
      @action="handleComposerAction"
      :disabled-control-buttons="['save']"
    />
  </q-dialog>

  <!-- 运行结果 -->
  <CommandRunResult ref="result"></CommandRunResult>
</template>

<script>
import { defineAsyncComponent, computed } from "vue";
import CommandConfig from "components/editor/CommandConfig.vue";
import CommandRunResult from "components/CommandRunResult";
import CommandComposer from "components/composer/CommandComposer.vue";
import CommandLanguage from "components/editor/CommandLanguage";
import CommandActions from "components/editor/CommandActions";
import programs from "js/options/programs.js";
import { useCommandManager } from "js/commandManager.js";
import { getUniqueId } from "js/common/uuid.js";
import { editorVersionStore } from "js/editorVersionStore.js";
import { aiConversationStore } from "js/aiConversationStore.js";
import {
  applyCommandConfigPatch,
  createCommandContext,
} from "js/ai/editorCommandUtils.js";

// 预加载 MonacoEditor
const CodeEditorPromise = import("components/editor/CodeEditor.vue");
// 在空闲时预加载
if (window.requestIdleCallback) {
  window.requestIdleCallback(() => {
    CodeEditorPromise;
  });
} else {
  setTimeout(() => {
    CodeEditorPromise;
  }, 0);
}

// Performance Scripting > 500ms
const CodeEditor = defineAsyncComponent({
  loader: () => CodeEditorPromise,
  timeout: 3000,
});

export default {
  components: {
    CodeEditor,
    CommandConfig,
    CommandRunResult,
    CommandLanguage,
    CommandActions,
    CommandComposer,
  },
  emits: ["editorEvent"],
  data() {
    return {
      programLanguages: Object.keys(programs),
      showComposer: false,
      agentMode: true,
      listener: null,
      agentCommandTaskSnapshot: null,
      draftAgentSessionKey: `draft-command-${getUniqueId({ short: true })}`,
      composerInfo: {
        program: "quickcomposer",
      },
    };
  },
  setup() {
    const commandManager = useCommandManager();

    const defaultCommand = commandManager.getDefaultCommand("quickcommand");

    commandManager.state.currentCommand = {
      ...defaultCommand,
      ...commandManager.state.currentCommand,
    };

    const currentCommand = computed(() => {
      return commandManager.state.currentCommand;
    });

    return {
      commandManager,
      currentCommand,
    };
  },
  mounted() {
    editorVersionStore.migrateLegacyHistory(this.agentSessionKey);
    this.saveToHistory({
      content: this.currentCommand.cmd || "",
      source: "open",
      label: "打开编辑器",
    });
    document.addEventListener("keydown", this.handleKeydown);
  },
  beforeUnmount() {
    document.removeEventListener("keydown", this.handleKeydown);
  },
  computed: {
    isRunCodePage() {
      return this.$route.name === "code";
    },
    canCommandSave() {
      if (this.isRunCodePage) return false;
      if (window.utools.isDev()) return true;
      if (this.currentCommand.tags?.includes("默认")) return false;
      return true;
    },
    agentSessionKey() {
      return (
        this.currentCommand.features?.code || this.draftAgentSessionKey
      );
    },
    agentCommandContext() {
      return createCommandContext(this.currentCommand);
    },
    agentCommandAdapter() {
      return {
        read: () => createCommandContext(this.currentCommand),
        beginTask: () => this.beginAgentCommandTask(),
        applyPatch: (patch) => this.applyAgentCommandPatch(patch),
        rollbackTask: () => this.rollbackAgentCommandTask(),
      };
    },
  },
  watch: {
    agentSessionKey(newKey, oldKey) {
      if (!oldKey || !newKey || oldKey === newKey) return;
      this.migrateEditorStorage(oldKey, newKey);
    },
  },
  methods: {
    beginAgentCommandTask() {
      this.agentCommandTaskSnapshot = createCommandContext(this.currentCommand);
      return this.agentCommandTaskSnapshot;
    },
    applyAgentCommandPatch(patch) {
      const result = applyCommandConfigPatch(this.currentCommand, patch);
      this.commandManager.state.currentCommand = result.command;
      return {
        success: true,
        before: result.before,
        after: result.after,
        changedFields: result.changedFields,
        description: result.description,
      };
    },
    rollbackAgentCommandTask() {
      const snapshot = this.agentCommandTaskSnapshot;
      if (!snapshot) {
        return { success: false, error: "没有可恢复的命令配置" };
      }
      const command = window.lodashM.cloneDeep(this.currentCommand);
      command.features ||= {};
      command.features.cmds = snapshot.matchRules;
      command.features.platform = snapshot.platforms;
      command.features.mainPush = snapshot.mainPush;
      command.output = snapshot.output;
      this.commandManager.state.currentCommand = command;
      this.agentCommandTaskSnapshot = null;
      return { success: true, description: "已回滚本次 AI 命令配置修改" };
    },
    migrateEditorStorage(oldKey, newKey) {
      editorVersionStore.migrateLegacyHistory(oldKey);
      editorVersionStore.migrateCommandKey(oldKey, newKey);
      aiConversationStore.migrateConversation(oldKey, newKey);
    },
    handleComposerAction(actionType, actionData) {
      switch (actionType) {
        case "run":
          // actionData 完整命令
          this.runCurrentCommand(actionData);
          break;
        case "apply":
          // actionData 命令的cmd
          this.showComposer = false;
          this.commandManager.state.currentCommand.cmd = actionData;
          this.$refs.editor.formatDocument();
          break;
        case "close":
          this.showComposer = false;
          break;
      }
    },
    // 保存
    saveCurrentCommand() {
      const previousSessionKey = this.agentSessionKey;
      // 新命令保存前，先用当前（临时）标识记录代码；
      // saveCommand 生成正式 code 后会统一迁移，避免子组件 prop 更新时序导致记录丢失。
      this.saveToHistory({
        content: this.currentCommand.cmd || "",
        source: "save",
        label: "保存命令",
      });
      this.$emit("editorEvent", "save", this.currentCommand);
      const savedSessionKey =
        this.currentCommand.features?.code || this.draftAgentSessionKey;
      if (previousSessionKey !== savedSessionKey) {
        this.migrateEditorStorage(previousSessionKey, savedSessionKey);
      }
    },
    // 运行
    runCurrentCommand(command) {
      if (!command) {
        this.saveToHistory({
          content: this.currentCommand.cmd || "",
          source: "run",
          label: "运行命令",
        });
        command = { ...this.currentCommand };
      }
      this.$refs.result.runCurrentCommand(command);
    },
    handleAction(event, data) {
      switch (event) {
        case "run":
          this.runCurrentCommand();
          break;
        case "save":
          this.saveCurrentCommand();
          break;
        case "back":
          this.$emit("editorEvent", "back");
          break;
        case "show-composer":
          this.showComposer = true;
          break;
        case "insert-text":
          this.$refs.editor.replaceEditorSelection(data);
          break;
        case "restore":
          this.restoreHistory(data);
          break;
        default:
          break;
      }
    },
    saveToHistory(payload = {}) {
      const normalized =
        typeof payload === "string" ? { content: payload } : payload;
      this.$refs.editorActions.tryToSave(
        normalized.content ?? this.currentCommand.cmd ?? "",
        this.currentCommand.program,
        {
          source: normalized.source || "manual",
          label: normalized.label || "",
          metadata: normalized.metadata || {},
        }
      );
    },
    restoreHistory(item) {
      this.currentCommand.cmd = item.content;
      this.currentCommand.program = item.program;
    },
    getLanguage() {
      if (this.currentCommand.program !== "custom") {
        return this.currentCommand.program;
      }
      if (!this.currentCommand.customOptions.ext) return;
      let language = Object.values(programs).find(
        (program) => program.ext === this.currentCommand.customOptions.ext
      );
      if (!language) return;
      return language.name;
    },
    // 添加快捷键处理
    handleKeydown(e) {
      // 检查是否按下 Ctrl 键 (Windows) 或 Command 键 (Mac)
      const isCmdOrCtrl = window.utools.isMacOS() ? e.metaKey : e.ctrlKey;
      if (!isCmdOrCtrl) return;

      switch (e.key.toLowerCase()) {
        case "s":
          e.preventDefault();
          if (!this.canCommandSave) return;
          this.saveCurrentCommand();
          break;
        case "b":
          e.preventDefault();
          this.runCurrentCommand();
          break;
      }
    },
  },
};
</script>

<style scoped>
.command-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  border-radius: 10px;
  overflow: hidden;
  background-color: #fffffe;
  position: fixed;
  inset: 0;
}

.body--dark .command-editor {
  background-color: #1e1e1e;
}

.mode-switch {
  display: flex;
  padding: 2px;
  margin-left: 6px;
  border-radius: 9px;
  background: var(--transparent-bg-color);
}
.mode-switch [aria-pressed="true"] {
  background: color-mix(in srgb, var(--q-primary) 15%, transparent);
  color: var(--q-primary);
}

.command-editor-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
  height: 43px;
  padding: 0 12px;
  gap: 5px;
}

.command-editor-header :deep(.q-btn) {
  padding: 0 8px;
  min-height: 28px;
  border-radius: 7px;
}

.command-editor-header :deep(.q-btn__content) {
  font-size: 12px;
}

.command-editor-header :deep(.q-btn-dropdown__arrow) {
  margin-left: 0;
}

.command-editor-header :deep(.q-focus-helper) {
  display: none;
}

.command-editor-header :deep(.q-btn:hover) {
  filter: brightness(1.2);
  transition: all 0.2s ease;
}

.command-editor > .codeEditor {
  flex: 1;
  min-height: 0;
  border-radius: 10px;
  margin: 0 10px 10px;
  width: auto;
  border: 1px solid color-mix(in srgb, currentColor 10%, transparent);
  overflow: hidden;
}

.codeEditor :deep(.editor-container) {
  padding: 9px 0;
}

.codeEditor :deep(.placeholder-wrapper) {
  top: 9px;
  line-height: 20px;
}
</style>
