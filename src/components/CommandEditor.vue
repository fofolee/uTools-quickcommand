<template>
  <div class="command-editor">
    <CommandConfig
      v-if="!isRunCodePage"
      v-model="commandManager.state.currentCommand"
      :can-save="canCommandSave"
      @action="handleAction"
    />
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
      v-model:assistant-open="assistantOpen"
      placeholder="在这里编写脚本，点击运行查看结果"
      class="codeEditor"
      ref="editor"
    >
      <template #toolbar>
        <div class="command-editor-header" :class="{ compact: assistantOpen }">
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
          <q-btn flat dense no-caps icon="auto_awesome" label="AI 助手" aria-label="AI 助手"
            :aria-expanded="assistantOpen" :color="assistantOpen ? 'primary' : undefined"
            @click="assistantOpen = !assistantOpen">
            <q-tooltip>{{ assistantOpen ? "收起助手" : "展开助手" }}</q-tooltip>
          </q-btn>
        </div>
      </template>
    </CodeEditor>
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
import { iconBridge } from "js/commandIcon";
import { defineAsyncComponent, computed } from "vue";
import CommandConfig from "components/editor/CommandConfig.vue";
import CommandRunResult from "components/CommandRunResult";
import { importScript as parseCode } from "js/composer/core/importScript";
import { lookup as findCommandByValue } from "js/composer/catalog";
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
import { isWidgetCommand } from "js/commandRules";
import { previewDesktopWidget, closePreviewWidget } from "js/commandWidgets";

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
      composerSource: null,
      assistantOpen: true,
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
    if (this.isRunCodePage) document.addEventListener("keydown", this.handleKeydown);
  },
  beforeUnmount() {
    this.agentCommandTaskSnapshot = null;
    closePreviewWidget();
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
        readDraft: () => this.currentCommand,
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
      this.agentCommandTaskSnapshot = {
        ...createCommandContext(this.currentCommand),
        icon: this.currentCommand.features.icon,
        widget: window.lodashM.cloneDeep(this.currentCommand.widget || null),
      };
      return this.agentCommandTaskSnapshot;
    },
    async applyAgentCommandPatch({ generate_icon, icon_keywords, ...patch }) {
      const current = this.currentCommand;
      const snapshot = this.agentCommandTaskSnapshot;
      let generated;
      if (generate_icon === true) {
        const { explain, icon } = current.features;
        generated = await iconBridge.generate(explain, icon_keywords);
        if (
          current !== this.currentCommand ||
          current.features.explain !== explain ||
          current.features.icon !== icon ||
          !snapshot || snapshot !== this.agentCommandTaskSnapshot
        ) throw Error("草稿已更改，未替换图标");
      }
      const result = generated && !Object.keys(patch).length
        ? { command: current, changedFields: [], before: createCommandContext(current) }
        : applyCommandConfigPatch(current, patch);
      if (generated) {
        const next = result.command;
        result.command = { ...next, features: { ...next.features, icon: generated } };
        result.after = createCommandContext(result.command);
        result.changedFields.push("图标");
        result.description = "已更新" + result.changedFields.join("、") + "（尚未保存）";
      }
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
      command.features.icon = snapshot.icon;
      command.features.cmds = snapshot.matchRules;
      command.features.platform = snapshot.platforms;
      command.features.mainPush = snapshot.mainPush;
      command.output = snapshot.output;
      if (snapshot.widget) {
        command.widget = window.lodashM.cloneDeep(snapshot.widget);
      } else {
        delete command.widget;
      }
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
      closePreviewWidget();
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
      if (!this.isRunCodePage && isWidgetCommand(command)) {
        previewDesktopWidget(command);
        return;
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
          closePreviewWidget();
          this.$emit("editorEvent", "back");
          break;
        case "show-composer":
          {
            const command = this.commandManager.state.currentCommand;
            if (
              command.program === "quickcommand" &&
              command.cmd?.trim() &&
              command.cmd !== this.composerSource
            ) {
              try {
                this.composerInfo.flows = parseCode(
                  command.cmd,
                  findCommandByValue,
                  this.composerInfo.flows
                );
                this.composerSource = command.cmd;
              } catch (e) {
                quickcommand.showMessageBox(
                  "脚本无法自动导入，原代码保留。" + e.message,
                  "warning"
                );
              }
            }
          }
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
      const content = normalized.content ?? this.currentCommand.cmd ?? "";
      const program = this.currentCommand.program;
      // Monaco 异步加载时工具栏尚未挂载，首次快照仍需按当前会话写入。
      if (!this.$refs.editorActions) {
        return editorVersionStore.appendVersion(this.agentSessionKey, {
          ...normalized,
          content,
          program,
        });
      }
      this.$refs.editorActions.tryToSave(content, program, normalized);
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

.command-editor-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
  height: var(--toolbar-height);
  padding: 0 8px;
  gap: 5px;
}

/* 侧栏占用工具栏右侧，保留语言设置和独立运行页的运行按钮。 */
.compact :deep(.quickcommand-tools),
.compact :deep(.command-actions > :is(.version-btn, .special-var-btn, .q-separator)) {
  display: none;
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
  --toolbar-height: 43px;
  flex: 1;
  min-height: 0;
  border-radius: 10px;
  margin: 10px;
  column-gap: 8px;
  width: auto;
  border: 1px solid color-mix(in srgb, currentColor 10%, transparent);
  overflow: hidden;
}

.codeEditor :deep(.editor-column) {
  container-type: inline-size;
}
@container (max-width: 365px) {
  .compact :deep(.q-btn__content > .block) {
    display: none !important;
  }
  .compact :deep(.q-btn__content > .q-icon) {
    margin: 0;
  }
}
@container (max-width: 509px) {
  .codeEditor :deep(.assistant-pane) {
    top: var(--toolbar-height);
  }
}

.codeEditor :deep(.editor-container) {
  border-top: 1px solid var(--border-color);
  padding: 9px 0;
}

.codeEditor :deep(.placeholder-wrapper) {
  top: 9px;
  line-height: 20px;
}
</style>
