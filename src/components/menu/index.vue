<template>
  <q-dialog
    :model-value="modelValue"
    maximized
    transition-show="fade"
    transition-hide="fade"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <q-card class="settings-page">
      <aside>
        <div class="row items-center q-gutter-x-sm q-mb-md">
          <q-btn
            round
            dense
            flat
            icon="arrow_back"
            aria-label="返回主页"
            v-close-popup
          />
          <strong>设置</strong>
        </div>
        <button
          v-for="(item, id) in sections"
          :key="id"
          :class="{ selected: section === id }"
          @click="section = id"
        >
          <q-icon :name="item.icon" size="18px" />{{ item.title }}
        </button>
        <div class="spacer" />
        <button @click="showAIConfig = true">
          <q-icon name="auto_awesome" size="18px" />AI 设置<q-icon
            class="q-ml-auto"
            name="open_in_new"
          />
        </button>
        <button @click="showAbout = true">
          <q-icon name="help_outline" size="18px" />关于和帮助
        </button>
      </aside>
      <main ref="main">
        <div class="sheet">
          <h2>{{ sections[section].title }}</h2>
          <p>{{ sections[section].note }}</p>
          <template v-if="section === 'commands'">
            <div class="tag-setting row items-center no-wrap">
              <q-icon name="star_outline" size="20px" color="primary" />
              <div class="col ellipsis">
                {{ currentTag
                }}<small>收藏后可在 uTools 搜索标签名直接打开面板</small>
              </div>
              <q-btn
                v-if="activatedQuickPanels.includes(currentTag)"
                flat
                color="primary"
                label="取消收藏"
                @click="unMarkTag"
              />
              <q-btn
                v-else
                unelevated
                color="primary"
                label="收藏标签"
                @click="showPanelConf = true"
              />
            </div>
            <CommandManageMenu />
          </template>
          <UtilityFeaturesMenu v-else-if="section === 'tools'" />
          <EnvConfigMenu
            v-else-if="section === 'env'"
            @open-user-data="showUserData = true"
          />
          <PersonalizeMenu v-else-if="section === 'theme'" />
          <UserInfo
            v-show="section === 'account'"
            :allQuickCommandsLength="allQuickCommandsLength"
            :allFeaturesLength="allFeaturesLength"
          />
        </div>
      </main>
    </q-card>
  </q-dialog>
  <!-- 弹窗组件 -->
  <q-dialog v-model="showAbout">
    <AboutThis />
  </q-dialog>
  <q-dialog v-model="showPanelConf">
    <PanelSetting
      :currentTag="currentTag"
      @update-activated-quick-panels="activatedQuickPanels = $event"
    />
  </q-dialog>
  <q-dialog v-model="showUserData">
    <UserData :showInsertBtn="false" />
  </q-dialog>

  <q-dialog v-model="showAIConfig">
    <AIConfig @save="showAIConfig = false" />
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
import UserData from "components/popup/UserData.vue";
import { utoolsFull } from "js/utools.js";
import { useCommandManager } from "js/commandManager";

export default {
  name: "ConfigurationMenu",
  props: { modelValue: Boolean },
  emits: ["update:modelValue"],
  components: {
    AboutThis,
    PanelSetting,
    UserInfo,
    CommandManageMenu,
    UtilityFeaturesMenu,
    EnvConfigMenu,
    PersonalizeMenu,
    UserData,
    AIConfig,
  },
  data() {
    return {
      section: "commands",
      sections: {
        commands: {
          title: "命令管理",
          icon: "dashboard_customize",
          note: "导入和备份命令，或管理当前标签下的命令。",
        },
        tools: {
          title: "实用功能",
          icon: "widgets",
          note: "设置快速收藏，打开本地服务和调试工具。",
        },
        env: {
          title: "环境配置",
          icon: "terminal",
          note: "管理用户变量和本机脚本运行环境。",
        },
        theme: {
          title: "个性化",
          icon: "palette",
          note: "调整主题、布局和搜索偏好。",
        },
        account: {
          title: "我的账户",
          icon: "account_circle",
          note: "查看使用统计与会员权益。",
        },
      },
      commandManager: useCommandManager(),
      showAbout: false,
      showPanelConf: false,
      showUserData: false,
      showAIConfig: false,
      utools: utoolsFull,
    };
  },
  computed: {
    activatedQuickPanels: {
      get() {
        return this.commandManager.state.activatedQuickPanels;
      },
      set(value) {
        this.commandManager.state.activatedQuickPanels = value;
      },
    },
    currentTag() {
      return this.commandManager.state.currentTag;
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
      this.$refs.main?.scrollTo(0, 0);
    },
  },
  methods: {
    unMarkTag() {
      this.utools.removeFeature(`panel_${window.hexEncode(this.currentTag)}`);
      const newPanels = [...this.activatedQuickPanels];
      this.activatedQuickPanels = newPanels.filter(
        (panel) => panel !== this.currentTag
      );
      quickcommand.showMessageBox("取消收藏成功");
    },
  },
};
</script>

<style scoped>
.settings-page {
  display: grid;
  grid-template-columns: clamp(148px, 24vw, 206px) minmax(0, 1fr);
  background: var(--utools-bg-color);
  --line: color-mix(in srgb, currentColor 9%, transparent);
  --wash: color-mix(in srgb, currentColor 4%, transparent);
  font-size: 14px;
}
aside,
main {
  min-height: 0;
  overflow: auto;
}
aside {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 18px 12px;
  background: var(--wash);
  border-right: 1px solid var(--line);
}
strong {
  font-size: 17px;
}
aside > button {
  display: flex;
  align-items: center;
  gap: 10px;
  color: inherit;
  background: transparent;
  font-size: 13px;
  border: 0;
  border-radius: 10px;
  padding: 11px 12px;
  cursor: pointer;
}
aside > button:hover {
  background: var(--wash);
}
aside > button.selected {
  color: var(--q-primary);
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
  font-weight: 600;
}
.spacer {
  flex: 1;
}
.sheet {
  max-width: 680px;
  margin: auto;
  padding: 26px clamp(16px, 4vw, 42px);
}
h2 {
  font-size: 20px;
  font-weight: 600;
  line-height: 1.45;
  margin: 0;
  letter-spacing: 0;
}
p,
small {
  font-size: 12px;
  opacity: 0.66;
  display: block;
  margin: 4px 0 18px;
}
.tag-setting,
.sheet > :deep(.q-list) {
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 5px;
}
.tag-setting {
  padding: 14px;
  gap: 12px;
  margin-bottom: 16px;
  background: color-mix(in srgb, var(--q-primary) 5%, transparent);
}
.tag-setting small {
  margin-bottom: 0;
  white-space: normal;
}
.tag-setting .q-btn {
  border-radius: 9px;
  font-size: 12px;
}
.sheet :deep(.q-item) {
  border-radius: 10px;
  min-height: 48px;
  padding: 9px 12px;
  font-size: 13px;
}
.sheet :deep(.q-item__section--side .q-icon) {
  font-size: 19px;
}
.sheet :deep(.q-field--outlined .q-field__control) {
  border-radius: 9px;
}
</style>
