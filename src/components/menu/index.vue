<template>
  <q-menu
    target=".config-page-container"
    no-parent-event
    :model-value="modelValue"
    class="settings-drawer"
    :style="{ '--footer-height': footerHeight }"
    transition-show="slide-left"
    transition-hide="slide-right"
    :transition-duration="170"
    @before-show="section = 'home'; logStore.refresh()"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <header class="row items-center no-wrap">
      <q-btn
        v-if="section !== 'home'"
        flat
        round
        dense
        icon="arrow_back"
        aria-label="返回"
        @click="section = 'home'"
      />
      <strong class="col">{{ sections[section]?.title || "更多" }}</strong>
      <q-btn
        flat
        round
        dense
        icon="close"
        aria-label="关闭"
        v-close-popup
      />
    </header>
    <div class="sheet" ref="sheet">
      <UserInfo
        v-show="section === 'home'"
        ref="account"
        @appearance="section = 'theme'"
        @dock="navigate('dock')"
        :allQuickCommandsLength="allQuickCommandsLength"
        :allFeaturesLength="allFeaturesLength"
      />
      <main :key="section">
        <template v-if="section === 'home'">
          <h3>快捷设置</h3>
          <button
            v-if="currentTag && currentTag !== '搜索结果'"
            class="favorite"
            @click="favorite ? unMarkTag() : (showPanelConf = true)"
          >
            <q-icon :name="favorite ? 'star' : 'star_outline'" size="18px" />
            <span class="ellipsis">{{ currentTag }}</span>
            <small>{{ favorite ? "取消收藏" : "收藏标签" }}</small>
            <q-tooltip>收藏后可在 uTools 搜索标签名直接打开面板</q-tooltip>
          </button>
          <q-item tag="label">
            <q-item-section side>
              <q-icon name="search" />
            </q-item-section>
            <q-item-section class="flex">自动聚焦搜索</q-item-section>
            <q-tooltip>进入插件时自动聚焦搜索</q-tooltip>
            <q-item-section side>
              <q-toggle
                dense
                v-model="$root.profile.autofocusSearch"
                color="primary"
                @update:model-value="$root.saveProfile"
              />
            </q-item-section>
          </q-item>
          <h3>管理与配置</h3>
          <nav>
            <button
              v-for="(item, id) in sections"
              :key="id"
              @click="navigate(id)"
            >
              <q-icon :name="item.icon" size="18px" />{{ item.title }}
              <small v-if="id === 'logs' && logStore.state.activeCount" class="premium">{{
                logStore.state.activeCount
              }}</small>
              <small v-else-if="item.premium" class="premium">{{
                id === "dock" && !$root.isVIP ? "试用" : "会员"
              }}</small>
              <q-icon v-if="item.dialog" name="open_in_new" size="12px" />
            </button>
          </nav>
        </template>
        <CommandManageMenu v-else-if="section === 'commands'" />
        <DockSettings v-else-if="section === 'dock'" />
        <UtilityFeaturesMenu v-else-if="section === 'tools'" />
        <template v-else-if="section === 'theme'">
          <ThemeStudio @membership="$refs.account.showPayPage = true">
            <h3>自定义外观 · 会员专享</h3>
            <PersonalizeMenu v-if="$root.isVIP" />
            <p v-else class="hint">
              会员还可自选主题色、设置背景图片、调节玻璃效果和使用紧凑标签栏。
            </p>
          </ThemeStudio>
        </template>
      </main>
    </div>
  </q-menu>
  <q-dialog v-model="showEnv">
    <EnvConfigMenu />
  </q-dialog>
  <!-- 弹窗组件 -->
  <q-dialog v-model="showAbout">
    <AboutThis />
  </q-dialog>
  <q-dialog v-model="showPanelConf">
    <PanelSetting
      :currentTag="currentTag"
      @update-activated-quick-panels="commandManager.getActivatedFeatures()"
    />
  </q-dialog>

  <q-dialog v-model="showAIConfig">
    <AIConfig @save="showAIConfig = false" />
  </q-dialog>

  <q-dialog v-model="showLogs">
    <LogCenterDialog @action="handleLogAction" />
  </q-dialog>
</template>

<script>
import AboutThis from "components/popup/AboutThis";
import PanelSetting from "components/popup/PanelSetting";
import UserInfo from "components/popup/UserInfo";
import CommandManageMenu from "components/menu/CommandManageMenu.vue";
import UtilityFeaturesMenu from "components/menu/UtilityFeaturesMenu.vue";
import EnvConfigMenu from "components/menu/EnvConfigMenu.vue";
import PersonalizeMenu from "components/menu/PersonalizeMenu.vue";
import AIConfig from "components/ai/models/AIConfig.vue";
import LogCenterDialog from "components/logs/LogCenterDialog.vue";
import DockSettings from "./DockSettings.vue";
import ThemeStudio from "./ThemeStudio.vue";
import { utoolsFull } from "js/utools.js";
import { useCommandManager } from "js/commandManager";
import { useRunLogStore } from "js/runLogStore";

export default {
  name: "ConfigurationMenu",
  props: { modelValue: Boolean, footerHeight: String },
  emits: ["update:modelValue", "log-action"],
  components: {
    AboutThis,
    PanelSetting,
    UserInfo,
    CommandManageMenu,
    UtilityFeaturesMenu,
    EnvConfigMenu,
    PersonalizeMenu,
    ThemeStudio,
    DockSettings,
    AIConfig,
    LogCenterDialog,
  },
  data() {
    return {
      section: "home",
      showEnv: false,
      sections: {
        commands: { title: "命令管理", icon: "dashboard_customize" },
        ai: { title: "AI 设置", icon: "auto_awesome", dialog: "showAIConfig" },
        dock: { title: "桌面悬浮栏", icon: "picture_in_picture_alt", premium: true },
        theme: { title: "外观", icon: "palette", premium: true },
        env: { title: "环境配置", icon: "terminal", dialog: "showEnv" },
        logs: { title: "日志中心", icon: "receipt_long", dialog: "showLogs" },
        tools: { title: "扩展工具", icon: "widgets" },
        about: {
          title: "关于和帮助",
          icon: "help_outline",
          dialog: "showAbout",
        },
      },
      commandManager: useCommandManager(),
      logStore: useRunLogStore(),
      showAbout: false,
      showPanelConf: false,
      showLogs: false,
      showAIConfig: false,
      utools: utoolsFull,
    };
  },
  computed: {
    favorite() {
      return this.commandManager.state.activatedQuickPanels.includes(
        this.currentTag
      );
    },
    currentTag() {
      return this.commandManager.state.activePageTag;
    },
    allQuickCommandsLength() {
      return Object.keys(this.commandManager.state.allQuickCommands).length;
    },
    allFeaturesLength() {
      return this.commandManager.state.activatedQuickCommandFeatureCodes.length;
    },
  },
  watch: {
    section() {
      this.$refs.sheet?.scrollTo(0, 0);
    },
  },
  mounted() {
    window.addEventListener("blur", this.closeMenu);
    document.addEventListener("focusin", this.checkFocus, true);
    document.addEventListener("pointerdown", this.checkFocus, true);
  },
  beforeUnmount() {
    window.removeEventListener("blur", this.closeMenu);
    document.removeEventListener("focusin", this.checkFocus, true);
    document.removeEventListener("pointerdown", this.checkFocus, true);
  },
  methods: {
    closeMenu() {
      // 系统选图窗口会暂时拿走焦点，保留文件输入以接收选择结果。
      if (this.$refs.sheet?.querySelector(".q-file:focus-within")) return;
      if (this.modelValue) this.$emit("update:modelValue", false);
    },
    checkFocus(event) {
      // Quasar 将子菜单和对话框挂载到 body。
      if (
        this.modelValue &&
        this.$refs.sheet &&
        !event.target.closest(".q-menu, .q-dialog, .settings-trigger")
      ) {
        this.$emit("update:modelValue", false);
      }
    },
    navigate(id) {
      const { dialog } = this.sections[id];
      if (dialog) this[dialog] = true;
      else this.section = id;
    },
    unMarkTag() {
      this.utools.removeFeature(`panel_${window.hexEncode(this.currentTag)}`);
      this.commandManager.getActivatedFeatures();
      quickcommand.showMessageBox("取消收藏成功");
    },
    handleLogAction(payload) {
      this.showLogs = false;
      this.$emit("update:modelValue", false);
      this.$emit("log-action", payload);
    },
  },
};
</script>

<style scoped>
:global(.settings-drawer.q-menu) {
  top: 6px !important;
  left: auto !important;
  right: 6px;
  width: min(300px, calc(100vw - 12px));
  height: calc(100vh - var(--footer-height) - 8px);
  max-height: none !important;
  max-width: none !important;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  --wash: color-mix(in srgb, currentColor 5%, transparent);
}
header {
  flex: none;
  padding: 9px 12px 7px 16px;
  gap: 6px;
  font-size: 15px;
  border-bottom: 1px solid color-mix(in srgb, currentColor 9%, transparent);
}
header .q-btn {
  font-size: 12px;
}
.sheet {
  overflow: auto;
  padding: 10px 12px;
}
main {
  animation: enter-sheet 160ms ease-out;
}

@keyframes enter-sheet {
  from {
    opacity: 0;
    transform: translateX(8px);
  }
}
h3 {
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  margin: 12px 6px 5px;
  opacity: 0.68;
}
.hint {
  font-size: 12px;
  line-height: 1.7;
  padding: 0 6px;
  opacity: 0.75;
}
.premium {
  margin-left: auto;
  color: var(--q-primary);
  background: var(--q-primary-opacity-10);
  border-radius: 5px;
  padding: 1px 4px;
  font-size: 10px;
}
nav {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
nav button,
.favorite {
  cursor: pointer;
  color: inherit;
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  background: var(--wash);
  border: none;
  border-radius: 10px;
  padding: 10px 7px;
}
nav button > .q-icon:first-child {
  color: var(--q-primary);
}
nav button {
  transition: background-color 150ms;
  white-space: nowrap;
}
.favorite {
  width: 100%;
  min-height: 36px;
  padding: 5px 9px;
  gap: 10px;
  border-radius: 9px;
  font-size: 13px;
  background: transparent;
}
.favorite small {
  opacity: 0.68;
}
.favorite small,
nav button .q-icon + .q-icon {
  margin-left: auto;
  flex: none;
  font-size: 12px;
}
nav button .q-icon + .q-icon {
  opacity: 0.55;
}
nav button:hover,
.favorite:hover {
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
}
.sheet :deep(.q-item) {
  border-radius: 9px;
  min-height: 36px;
  font-size: 13px;
  padding: 5px 9px;
}
.sheet :deep(.q-item__section--side) {
  padding-right: 10px;
  min-width: 0;
}
.sheet :deep(.q-expansion-item__toggle-icon-container) {
  padding-right: 0;
}
.sheet :deep(.q-item__section--main + .q-item__section--side) {
  padding: 0;
}
.sheet :deep(.q-item__section--side > .q-icon) {
  font-size: 18px;
}
.sheet :deep(.q-field) {
  font-size: 12px;
}
</style>
