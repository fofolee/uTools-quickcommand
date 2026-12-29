<template>
  <div class="config-page-container">
    <!-- 主界面内容 -->
    <div class="main-content" :inert="assistantOpen || isEditorShow">
      <BackgroundLayer />
      <q-btn
        flat
        no-caps
        class="start-entry"
        :class="{ active: startOpen }"
        :style="{ width: tabBarWidth, height: entryHeight }"
        :aria-pressed="startOpen"
        aria-label="开始"
        @click="startOpen = !startOpen"
      >
        <q-icon v-if="tabBarWidth !== '52px'" name="home" size="17px" />
        开始
      </q-btn>
      <Transition name="switch" appear>
        <StartPage
          v-if="startOpen"
          :style="{ left: tabBarWidth }"
          :commands="allQuickCommands"
          :threads="threads"
          :recent-editors="commandManager.state.recentEditors"
          @assistant="openWorkbench"
          @create="addNewCommand"
          @edit="editCommand"
          @locate="$refs.panels.locate($event)"
          @settings="settings = true"
        />
      </Transition>
      <!-- 标签栏 -->
      <TagBar
        :style="{ top: entryHeight }"
        :start-open="startOpen"
        @browse="startOpen = false"
        :tab-bar-width="tabBarWidth"
      />
      <CommandPanels
        ref="panels"
        v-show="!startOpen"
        :footer-bar-height="footerBarHeight"
        :tab-bar-width="tabBarWidth"
        @command-changed="commandChanged"
      />
      <!-- 底栏 -->
      <FooterBar
        v-show="!startOpen"
        :settings="settings"
        @settings="settings = !settings"
        @assistant="openWorkbench"
        :height="footerBarHeight"
        :left="tabBarWidth"
        @add-new="addNewCommand"
      />
      <ConfigurationMenu
        v-model="settings"
        :footer-height="startOpen ? '0px' : footerBarHeight"
        @log-action="handleLogAction"
      />
    </div>

    <Transition name="workbench">
      <section
        v-if="assistantMounted"
        v-show="assistantOpen && !isEditorShow"
        role="dialog"
        aria-modal="true"
        aria-label="AI 工作台"
        class="workbench-dialog"
        @keydown.esc.stop="closeWorkbench"
      >
        <BackgroundLayer />
        <q-btn
          class="close-workbench"
          flat
          round
          dense
          icon="close"
          aria-label="关闭 AI 工作台"
          @click="closeWorkbench"
        />
        <AIAssistantSideBar
          ref="workbench"
          management
          :session-key="sessionKey"
          @threads="threads = $event"
          @command-changed="commandChanged"
          @close="closeWorkbench"
        />
      </section>
    </Transition>

    <!-- 命令编辑界面 -->
    <transition name="slide">
      <div v-if="isEditorShow" class="editor-container">
        <component :is="editorComponent" @editorEvent="handleEditorEvent" />
      </div>
    </transition>

    <CommandRunResult ref="result"></CommandRunResult>
  </div>
</template>

<script>
import { editableTriggers, isWidgetCommand } from "js/commandRules";
import { focusDesktopWidget } from "js/commandWidgets";
import { useCommandManager } from "js/commandManager.js";
import { utoolsFull } from "js/utools.js";
import CommandEditor from "components/CommandEditor";
import ComposerEditor from "components/ComposerEditor";
import AIAssistantSideBar from "components/ai/AIAssistantSideBar.vue";
import ConfigurationMenu from "components/menu";
import { aiConversationStore } from "js/aiConversationStore";
import StartPage from "components/config/StartPage.vue";
import FooterBar from "components/config/FooterBar.vue";
import TagBar from "components/config/TagBar.vue";
import BackgroundLayer from "components/config/BackgroundLayer.vue";
import CommandPanels from "components/config/CommandPanels.vue";
import CommandRunResult from "components/CommandRunResult.vue";
// Performance Rendering > 300ms

export default {
  components: {
    CommandEditor,
    ComposerEditor,
    CommandRunResult,
    ConfigurationMenu,
    StartPage,
    FooterBar,
    AIAssistantSideBar,
    TagBar,
    BackgroundLayer,
    CommandPanels,
  },
  data() {
    return {
      commandManager: useCommandManager(),
      utools: utoolsFull,
      isEditorShow: false,
      commandEditorAction: {},
      footerBarHeight: "48px",
      settings: false,
      sessionKey: "management-assistant",
      threads: [],
      assistantOpen: false,
      assistantMounted: false,
      returnFocus: null,
      editorComponent: "CommandEditor",
    };
  },
  computed: {
    entryHeight() {
      return this.$root.profile.denseTagBar ? "36px" : "48px";
    },
    startOpen: {
      get() {
        return this.commandManager.state.startOpen;
      },
      set(value) {
        this.commandManager.state.startOpen = value;
      },
    },
    allQuickCommands() {
      return this.commandManager.state.allQuickCommands;
    },
    allQuickCommandTags() {
      return this.commandManager.state.allQuickCommandTags;
    },
    currentTag: {
      get() {
        return this.commandManager.state.currentTag;
      },
      set(value) {
        this.commandManager.state.currentTag = value;
      },
    },
    // 标签栏宽度
    tabBarWidth() {
      return this.$root.profile.commandCardStyle === "mini" ? "52px" : "80px";
    },
    fromNewCommand() {
      return this.$route.name === "newcommand";
    },
    fromImportCommand() {
      return this.$route.name === "importcommand";
    },
  },
  created() {
    this.startOpen =
      !this.fromNewCommand &&
      !this.fromImportCommand &&
      !this.$route.params.tags;
    this.threads = aiConversationStore.directory(this.sessionKey).items;
  },
  mounted() {
    this.initPage();
  },
  methods: {
    resumeAssistant() {
      if (this.assistantOpen) this.$refs.workbench?.resume();
    },
    closeWorkbench() {
      this.assistantOpen = false;
      this.$nextTick(() => this.returnFocus?.focus({ preventScroll: true }));
    },
    async openWorkbench({ prompt, thread, send, accepted } = {}) {
      if (!this.assistantOpen) this.returnFocus = document.activeElement;
      this.assistantMounted = true;
      this.assistantOpen = true;
      await this.$nextTick();
      const chat = this.$refs.workbench;
      chat.activate();
      if (prompt || thread)
        chat.startFromHome({ prompt, thread, send, accepted });
    },
    // 初始化
    initPage() {
      if (this.fromNewCommand) {
        // newcommand 直接新建命令
        this.addNewCommand();
      } else if (this.fromImportCommand) {
        // importcommand 导入命令
        this.commandManager.importCommand(this.$root.enterData.payload);
      }
      this.$router.push("/configuration");
      if (this.$route.params.tags) {
        this.changeCurrentTag(window.hexDecode(this.$route.params.tags));
        this.$root.profile.commandCardStyle = "mini";
      }
      if (this.$root.firstVisit && this.startOpen) {
        this.$root.firstVisit = false;
        this.showChangeLog(true);
      } else this.showChangeLog();
      // 异步读取
      // 获取所有已启用的命令的 features 以及面板名称
      setTimeout(this.commandManager.getActivatedFeatures(), 0);
      // 获取所有的命令（导出的格式）
      setTimeout(this.commandManager.getAllQuickCommands(), 0);
    },
    // 监听命令变更事件
    commandChanged(event) {
      switch (event.type) {
        case "remove":
          this.removeCommand(event.data);
          return;
        case "enable":
          this.enableCommand(event.data);
          return;
        case "disable":
          this.disableCommand(event.data);
          return;
        case "locate": {
          const command = this.allQuickCommands[event.data];
          if (!command) return;
          this.assistantOpen = false;
          this.$refs.panels.locate(command);
          return;
        }
        case "edit":
          this.editCommand(event.data);
          return;
        case "run":
          this.runCommand(event.data);
          return;
        case "createCopy":
          this.createCommandCopy(event.data);
          return;
        default:
          return;
      }
    },
    changeCurrentTag(tagName) {
      this.commandManager.changeCurrentTag(tagName);
    },
    runCommand(code) {
      const command = this.allQuickCommands[code];
      if (isWidgetCommand(command)) {
        const isActivated =
          this.commandManager.state.activatedQuickCommandFeatureCodes.includes(
            code
          );
        focusDesktopWidget(command, isActivated);
        return;
      }
      this.$refs.result.runCurrentCommand(command);
    },
    // 启用命令
    enableCommand(code) {
      this.commandManager.enableCommand(code);
    },
    // 禁用命令
    disableCommand(code) {
      this.commandManager.disableCommand(code);
    },
    // 删除命令
    removeCommand(code) {
      if (
        this.$root.nativeTasks[code] ||
        this.$root.nativeProfile.crontabs[code]
      ) {
        try {
          this.$root.deleteSchedule(code);
        } catch (error) {
          return quickcommand.showMessageBox(error.message, "error");
        }
      }
      this.commandManager.removeCommand(code);
      if (!this.allQuickCommandTags.includes(this.currentTag)) {
        this.changeCurrentTag("默认");
      }
    },
    // 创建命令副本
    createCommandCopy(code) {
      this.commandManager.createCommandCopy(code);
    },
    // 编辑命令
    editCommand(commandOrCode) {
      // 防止多次触发
      if (this.isEditorShow) return;
      // 即可传入 code，也可直接传入 command
      const command =
        typeof commandOrCode === "string"
          ? this.allQuickCommands[commandOrCode]
          : commandOrCode;
      this.editorComponent =
        command.program === "quickcomposer"
          ? "ComposerEditor"
          : "CommandEditor";
      const draft = window.lodashM.cloneDeep(command);
      draft.features.cmds = editableTriggers(draft);
      this.commandManager.state.currentCommand = draft;
      this.commandManager.rememberEditor(command.features.code);
      this.isEditorShow = true;
    },
    // 新建命令
    addNewCommand(program = "quickcommand", sample = {}) {
      // 防止多次触发
      if (this.isEditorShow) return;
      this.editorComponent =
        program === "quickcomposer" ? "ComposerEditor" : "CommandEditor";
      this.commandManager.state.currentCommand = {
        ...this.commandManager.getDefaultCommand(program),
        ...sample,
      };
      this.isEditorShow = true;
    },
    async handleLogAction(payload) {
      if (!payload) return;
      if (payload.type === "run" && payload.code) {
        this.runCommand(payload.code);
      } else if (payload.type === "edit" && payload.code) {
        this.editCommand(payload.code);
      } else if (payload.type === "diagnose-ai" && payload.prompt) {
        await this.openWorkbench();
        this.$refs.workbench?.suggest?.(payload.prompt);
      }
    },
    handleEditorEvent(event, data) {
      switch (event) {
        case "save":
          this.commandManager.saveCommand(data);
          break;
        case "back":
          this.isEditorShow = false;
          break;
        default:
          return;
      }
    },
    showChangeLog(skip = false) {
      const changeLog = require("raw-loader!src/markdown/CHANGELOG.md").default;
      const lastVersion = changeLog.split("\n")[0].split(" ")[1];
      let loggedVersion =
        this.utools.dbStorage.getItem("cfg_loggedVersion") || "0.0.0";
      if (loggedVersion < lastVersion) {
        if (skip)
          return this.utools.dbStorage.setItem(
            "cfg_loggedVersion",
            lastVersion
          );
        quickcommand.showConfirmBox(
          `
          <div class="markdown">
            ${quickcommand.markdownParse(changeLog)}
          </div>
          `,
          "更新日志",
          true,
          700
        );
        this.utools.dbStorage.setItem("cfg_loggedVersion", lastVersion);
      }
    },
  },
};
</script>

<style scoped>
.start-entry {
  position: absolute;
  inset: 0 auto auto 0;
  z-index: 1;
  font-weight: 600;
  border-radius: 0;
  padding: 0;
}
.start-entry i {
  margin-right: 4px;
}
.start-entry.active {
  color: var(--q-primary);
  background: color-mix(in srgb, var(--q-primary) 9%, transparent);
  box-shadow: inset 2px 0 var(--q-primary);
}
.workbench-dialog {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: var(--utools-bg-color);
  color: var(--utools-font-color);
}
.workbench-dialog .ai-assistant {
  position: relative;
  max-width: min(840px, calc(100% - 88px));
  margin: auto;
}
.workbench-dialog .close-workbench {
  position: absolute;
  z-index: 1;
  top: 12px;
  right: 12px;
  background: color-mix(in srgb, var(--utools-bg-color) 82%, transparent);
  box-shadow: 0 0 0 1px color-mix(in srgb, currentColor 10%, transparent);
}
.switch-enter-active,
.switch-leave-active,
.workbench-enter-active,
.workbench-leave-active {
  transition: opacity 0.18s ease, transform 0.22s ease;
}
.switch-leave-active,
.workbench-leave-active {
  pointer-events: none;
}
.switch-enter-from,
.switch-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
.workbench-enter-from,
.workbench-leave-to {
  opacity: 0;
  transform: translateY(12px) scale(0.985);
}
@media (prefers-reduced-motion: reduce) {
  .switch-enter-active,
  .switch-leave-active,
  .workbench-enter-active,
  .workbench-leave-active,
  .editor-container.slide-enter-active,
  .editor-container.slide-leave-active {
    transition: none;
  }
}
.config-page-container {
  /* 小窗口把上方的 uTools 搜索栏计入居中范围，随窗口增高逐渐取消补偿。 */
  --search-bar-offset: clamp(0px, 220px - 30vh, 55px);
  position: relative;
  height: 100vh;
  width: 100%;
  overflow: hidden;
}

.editor-container {
  color: var(--utools-font-color);
  overflow: hidden;
  position: fixed;
  inset: 0;
  z-index: 5000;
  background: var(--utools-bg-color);
}

/* 编辑器容器动画 */
.slide-enter-active,
.slide-leave-active {
  transition: transform 0.3s ease-in-out;
}

.slide-enter-from {
  transform: translateY(100%);
}

.slide-leave-to {
  transform: translateY(100%);
}

.slide-enter-to,
.slide-leave-from {
  transform: translateY(0);
}
</style>
