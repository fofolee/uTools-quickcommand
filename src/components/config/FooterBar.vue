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
      <div class="actions row no-wrap items-center">
        <q-btn
          flat
          label="视图"
          :icon="
            views.find((v) => v.value === $root.profile.commandCardStyle)
              ?.icon || 'dashboard'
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
                @click="$root.profile.commandCardStyle = view.value"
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
              <q-separator class="q-my-xs" />
              <q-item clickable @click="$emit('open-dock')">
                <q-item-section side><q-icon name="picture_in_picture_alt" size="18px" /></q-item-section>
                <q-item-section>打开桌面悬浮栏
                  <q-item-label caption>使用当前列表中的可运行命令</q-item-label>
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
        <q-btn flat icon="groups" label="分享中心" @click="goShareCenter" />
        <q-btn
          flat
          icon="settings"
          label="设置"
          class="settings-trigger"
          :aria-expanded="settings"
          @click="settings = !settings"
        />
        <q-btn-group unelevated class="create" color="primary">
          <q-btn
            color="primary"
            icon="add"
            label="新建命令"
            @click="$emit('add-new', 'quickcommand')"
          >
            <q-tooltip>新建脚本</q-tooltip>
          </q-btn>
          <q-btn
            color="primary"
            class="compose"
            icon="expand_more"
            aria-label="新建可视化编排"
            @click="$emit('add-new', 'quickcomposer')"
          >
            <q-tooltip>新建可视化编排</q-tooltip>
          </q-btn>
        </q-btn-group>
      </div>
    </div>
    <ConfigurationMenu v-model="settings" :footer-height="height" />
  </div>
</template>

<script>
import ConfigurationMenu from "components/menu";
import { useCommandManager } from "js/commandManager.js";

export default {
  name: "FooterBar",
  components: {
    ConfigurationMenu,
  },
  props: {
    height: {
      type: String,
      default: "40px",
    },
    left: {
      type: String,
      required: true,
    },
  },
  emits: ["add-new", "open-dock"],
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
      settings: false,
      commandManager: useCommandManager(),
      views: [
        { value: "normal", icon: "dashboard", label: "双列视图" },
        { value: "dense", icon: "apps", label: "三列视图" },
        { value: "mini", icon: "view_comfy", label: "五列面板" },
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
.footer-bar .compose {
  padding: 0 4px;
  border-left: 1px solid #ffffff40;
}
.footer-bar .compose :deep(.q-icon) {
  margin: 0;
}
@container (max-width: 590px) {
  .footer-bar :deep(.q-btn) {
    padding: 0 4px;
  }
  .actions {
    gap: 0;
  }
}
</style>
