<template>
  <div class="config-page-container">
    <!-- 主界面内容 -->
    <div class="main-content">
      <BackgroundLayer />
      <AIEntry
        :tab-bar-width="tabBarWidth"
        :active="assistantOpen"
        @open="assistantOpen ? (assistantOpen = false) : openWorkbench()"
      />
      <!-- 标签栏 -->
      <TagBar
        :style="{ top: $root.profile.denseTagBar ? '36px' : '48px' }"
        :assistant-open="assistantOpen"
        @browse="assistantOpen = false"
        :tab-bar-width="tabBarWidth"
      />
      <CommandPanels
        ref="panels"
        v-show="!assistantOpen"
        :footer-bar-height="footerBarHeight"
        :tab-bar-width="tabBarWidth"
        @command-changed="commandChanged"
      />
      <!-- 底栏 -->
      <FooterBar
        v-show="!assistantOpen"
        :height="footerBarHeight"
        :left="tabBarWidth"
        @add-new="addNewCommand"
        @log-action="handleLogAction"
      />
    </div>

    <AIAssistantSideBar
      v-if="assistantMounted"
      v-show="assistantOpen && !isEditorShow"
      ref="workbench"
      :style="{
        position: 'absolute',
        inset: '0 0 0 ' + tabBarWidth,
        borderLeft: '1px solid var(--border-color)',
      }"
      management
      session-key="management-assistant"
      @command-changed="commandChanged"
      @keydown.esc.stop="assistantOpen = false"
      @close="assistantOpen = false"
    />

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
import AIEntry from "components/config/AIEntry.vue";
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
    AIEntry,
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
      assistantOpen: false,
      assistantMounted: false,
      editorComponent: "CommandEditor",
    };
  },
  computed: {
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
  mounted() {
    this.initPage();
  },
  methods: {
    resumeAssistant() {
      if (this.assistantOpen) this.$refs.workbench?.resume();
    },
    async openWorkbench() {
      this.assistantMounted = true;
      this.assistantOpen = true;
      await this.$nextTick();
      this.$refs.workbench.activate();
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
      if (
        this.$root.firstVisit &&
        !this.fromNewCommand &&
        !this.fromImportCommand &&
        !this.$route.params.tags
      ) {
        this.$root.firstVisit = false;
        this.openWorkbench();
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
      this.isEditorShow = true;
    },
    // 新建命令
    addNewCommand(program = "quickcommand") {
      // 防止多次触发
      if (this.isEditorShow) return;
      this.editorComponent =
        program === "quickcomposer" ? "ComposerEditor" : "CommandEditor";
      this.commandManager.state.currentCommand =
        this.commandManager.getDefaultCommand(program);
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
.config-page-container {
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
