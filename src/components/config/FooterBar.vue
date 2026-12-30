<template>
  <div
    class="absolute-bottom footer-bar"
    :style="{ height: height, left: left }"
  >
    <div class="row items-center no-wrap full-height">
      <!-- 搜索栏 -->
      <div class="col search-input">
        <q-input
          :model-value="commandSearchKeyword"
          @update:model-value="updateSearch"
          debounce="200"
          borderless
          dense
          :autofocus="$root.profile.autofocusSearch"
          placeholder="搜索命令或拼音首字母"
        >
          <template v-slot:prepend>
            <q-icon name="search" />
          </template>
        </q-input>
      </div>
      <span class="command-count">共 {{ commandCount }} 个命令</span>
      <div class="actions row no-wrap items-center">
        <q-btn
          flat
          no-caps
          icon="qc_ai"
          label="AI"
          color="primary"
          aria-label="AI 工作台"
          @click="$emit('assistant')"
        >
          <q-tooltip>问 AI 或创建命令</q-tooltip>
        </q-btn>
        <q-btn
          flat
          label="视图"
          :icon="
            views.find((v) => v.value === $root.profile.commandCardStyle)
              ?.icon || 'qc_standard'
          "
        >
          <q-menu
            auto-close
            anchor="top left"
            self="bottom left"
            :offset="[0, 7]"
          >
            <q-list dense class="q-py-xs">
              <q-item
                v-for="view in views"
                :key="view.value"
                clickable
                :active="$root.profile.commandCardStyle === view.value"
                @click="
                  $root.profile.commandCardStyle = view.value;
                  $root.saveProfile();
                "
              >
                <q-item-section side
                  ><q-icon :name="view.icon" size="18px"
                /></q-item-section>
                <q-item-section
                  >{{ view.label }}
                  <q-item-label v-if="view.value === 'mini'" caption
                    >隐藏未启用及窗口匹配命令</q-item-label
                  >
                </q-item-section>
              </q-item>
              <template v-if="isDev">
                <q-separator class="q-my-xs" />
                <q-item clickable @click="$q.dark.toggle()">
                  <q-item-section side
                    ><q-icon
                      :name="$q.dark.isActive ? 'light_mode' : 'dark_mode'"
                      size="18px"
                  /></q-item-section>
                  <q-item-section>{{
                    $q.dark.isActive ? "亮色模式" : "暗色模式"
                  }}</q-item-section>
                </q-item>
              </template>
            </q-list>
          </q-menu>
        </q-btn>
        <q-btn flat icon="qc_share_center" label="分享中心" @click="goShareCenter" />
        <q-btn
          flat
          icon="menu"
          label="更多"
          class="settings-trigger"
          :aria-expanded="settings"
          @click="$emit('settings')"
        />
        <q-btn-group unelevated class="create" color="primary">
          <q-btn
            color="primary"
            icon="qc_command"
            label="新建命令"
            @click="$emit('add-new', 'quickcommand')"
          >
            <q-tooltip>编写脚本</q-tooltip>
          </q-btn>
          <q-btn
            color="primary"
            class="compose"
            icon="qc_flow"
            aria-label="可视化编排"
            @click="$emit('add-new', 'quickcomposer')"
          >
            <q-tooltip>可视化编排</q-tooltip>
          </q-btn>
        </q-btn-group>
      </div>
    </div>
  </div>
</template>

<script>
import { useCommandManager } from "js/commandManager.js";

export default {
  name: "FooterBar",
  props: {
    settings: Boolean,
    commandCount: Number,
    height: {
      type: String,
      default: "40px",
    },
    left: {
      type: String,
      required: true,
    },
  },
  emits: ["add-new", "settings", "assistant"],
  computed: {
    commandSearchKeyword() {
      return this.commandManager.state.commandSearchKeyword;
    },
    currentTag() {
      return this.commandManager.state.currentTag;
    },
    allQuickCommandTags: {
      get() {
        return this.commandManager.state.allQuickCommandTags;
      },
      set(value) {
        this.commandManager.state.allQuickCommandTags = value;
      },
    },
  },
  data() {
    return {
      commandManager: useCommandManager(),
      views: [
        { value: "normal", icon: "qc_standard", label: "标准" },
        { value: "dense", icon: "qc_dense", label: "高密度" },
        { value: "mini", icon: "qc_panel", label: "面板" },
      ],
      isDev: utools.isDev(),
      lastTag: "",
    };
  },
  methods: {
    goShareCenter() {
      utools.shellOpenExternal("https://qc.qaz.ink/");
    },
    // 搜索方法
    updateSearch(value) {
      this.commandManager.state.commandSearchKeyword = value;
      // 记录当前标签页
      let searchTagName = "搜索结果";
      if (this.currentTag !== searchTagName) this.lastTag = this.currentTag;
      if (this.commandSearchKeyword?.length > 1) {
        if (!this.allQuickCommandTags.includes(searchTagName))
          this.allQuickCommandTags.push(searchTagName);
        // 搜索时跳转到搜索结果标签
        this.commandManager.changeCurrentTag(searchTagName);
      } else {
        // 清空搜索回跳到之前标签
        if (this.allQuickCommandTags.slice(-1)[0] === searchTagName)
          this.allQuickCommandTags.pop();
        if (this.currentTag !== this.lastTag)
          this.commandManager.changeCurrentTag(this.lastTag);
      }
    },
  },
};
</script>

<style scoped>
.footer-bar {
  padding: 0 8px 0 4px;
  transition: left 0.25s ease;
  container-type: inline-size;
}
.search-input {
  min-width: 0;
  margin-right: 8px;
  padding: 0 5px 0 10px;
  background: color-mix(in srgb, currentColor 4%, transparent);
  border-radius: 10px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 10%, transparent);
}
.search-input:focus-within {
  box-shadow: inset 0 0 0 1px var(--q-primary);
}
.search-input :deep(.q-field__control) {
  background: transparent;
}
.search-input :deep(.q-field__control),
.search-input :deep(.q-field__marginal) {
  height: 34px;
  font-size: 12px;
}
.search-input :deep(.q-field__prepend i) {
  font-size: 18px;
}
.settings-trigger[aria-expanded="true"] {
  color: var(--q-primary);
  background: var(--q-primary-opacity-10);
}
.actions {
  gap: 3px;
}
.footer-bar :deep(.q-btn) {
  padding: 0 8px;
  min-height: 31px;
  font-size: 12px;
  border-radius: 8px;
}
.footer-bar :deep(.q-btn .q-icon) {
  font-size: 17px;
  margin-right: 4px;
}
.create {
  border-radius: 8px;
  overflow: hidden;
}
.create :deep(.q-btn) {
  border-radius: 0;
}
.create :deep(.q-btn:first-child .block) {
  position: relative;
  top: 1px;
}
.footer-bar .compose {
  min-width: 34px;
  padding: 0 7px;
  border-left: 1px solid #ffffff40;
}
.footer-bar .compose :deep(.q-icon) {
  margin: 0;
}
.command-count {
  display: none;
}
@container (min-width: 860px) {
  .search-input {
    max-width: min(440px, 40%);
    margin-inline: 8px 16px;
  }
  .command-count {
    display: block;
    font-size: 12px;
    opacity: 0.7;
    font-variant-numeric: tabular-nums;
  }
  .actions {
    margin-left: auto;
    gap: 8px;
    padding-right: 8px;
  }
}
@container (max-width: 650px) {
  .footer-bar :deep(.q-btn) {
    padding: 0 4px;
  }
  .actions {
    gap: 0;
  }
}
</style>
