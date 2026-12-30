<template>
  <div>
    <!-- 开关按钮 -->
    <div class="absolute activation" style="z-index: 1; right: 8px; top: 8px">
      <q-toggle
        :model-value="isActivated"
        :aria-label="isActivated ? '停用命令' : '启用命令'"
        color="primary"
        @click="toggleCommandActivated"
        size="sm"
        ><q-tooltip>{{
          isActivated ? "已启用，点击停用" : "点击启用"
        }}</q-tooltip></q-toggle
      >
    </div>

    <!-- 控制按钮组 -->
    <div class="absolute actions">
      <q-btn
        v-if="isRunButtonVisible || canShowWidget"
        dense
        flat
        :icon="canShowWidget ? 'open_in_new' : 'play_arrow'"
        :label="canShowWidget ? '显示' : '运行'"
        class="launch"
        @click="runCommand"
      />
      <span v-else class="state">{{
        !isActivated
          ? "已停用"
          : isWidget
          ? "当前系统不可用"
          : commandInfo.features.cmds[0]?.type === "window"
          ? "窗口触发"
          : "当前系统不可用"
      }}</span>
    </div>
    <div class="absolute secondary" :class="{ visible: menuOpen }">
      <q-btn
        flat
        dense
        size="12px"
        icon="edit"
        label="编辑"
        aria-label="编辑命令"
        @click="$emit('commandChanged', { type: 'edit', data: featureCode })"
        ><q-tooltip>编辑命令</q-tooltip></q-btn
      >
      <q-btn
        v-if="canEdit || !isWidget"
        dense
        flat
        round
        icon="more_horiz"
        aria-label="更多操作"
        size="12px"
      >
        <q-menu
          v-model="menuOpen"
          transition-show="jump-down"
          transition-hide="jump-up"
        >
          <q-list class="card-actions-menu" dense>
            <q-item
              clickable
              v-close-popup
              @click="toggleHomePin('cmd:' + featureCode)"
            >
              <q-item-section side>
                <q-icon :name="pinned ? 'bookmark' : 'bookmark_border'" :color="pinned ? 'primary' : undefined" />
              </q-item-section>
              <q-item-section>{{
                pinned ? "取消首页固定" : "固定到首页"
              }}</q-item-section>
            </q-item>
            <template v-if="canEdit">
              <q-item clickable v-close-popup @click="exportCommandFile">
                <q-item-section side>
                  <q-icon name="save" />
                </q-item-section>
                <q-item-section>导出</q-item-section>
              </q-item>

              <q-item clickable v-close-popup @click="exportCommandRaw">
                <q-item-section side>
                  <q-icon name="content_paste_go" />
                </q-item-section>
                <q-item-section>复制到剪贴板</q-item-section>
              </q-item>

              <q-item clickable v-close-popup @click="createCommandCopy">
                <q-item-section side>
                  <q-icon name="file_copy" />
                </q-item-section>
                <q-item-section>创建命令副本</q-item-section>
              </q-item>

              <q-item clickable @click="shareCommand" v-close-popup>
                <q-item-section side>
                  <q-icon name="share" />
                </q-item-section>
                <q-item-section>分享</q-item-section>
                <q-tooltip>分享到分享中心</q-tooltip>
              </q-item>

              <q-item
                clickable
                v-close-popup
                @click="
                  $root.refreshSchedules();
                  showCrontab = true;
                "
                :disable="!canAddCron"
              >
                <q-item-section side>
                  <q-icon name="timer" />
                </q-item-section>
                <q-item-section>定时任务</q-item-section>
                <q-tooltip>
                  在后台定时执行当前命令，仅匹配类型为关键字时可用，且一律忽略输出<br />
                  不同电脑间的定时任务不会同步
                </q-tooltip>
              </q-item>
              <q-separator />
              <q-item
                clickable
                v-close-popup
                class="text-negative"
                @click="removeCommand"
                ><q-item-section side
                  ><TrashIcon class="text-negative" /></q-item-section
                ><q-item-section>删除命令</q-item-section></q-item
              >
            </template>
          </q-list>
        </q-menu>
      </q-btn>
    </div>
    <q-icon
      v-if="cronExp || task"
      class="absolute schedule"
      name="timer"
      color="primary"
      size="15px"
      ><q-tooltip>已设置定时任务</q-tooltip></q-icon
    >
    <!-- 定时任务设置对话框 -->
    <q-dialog v-model="showCrontab">
      <CrontabSetting
        :cronExp="cronExp"
        :task="task"
        :code="featureCode"
        :label="commandInfo.features.cmds[0] || ''"
      />
    </q-dialog>
  </div>
</template>

<script>
import { shareCommand as forSharing } from "js/composer/core/passwords";
import { homePins, toggleHomePin } from "js/homePins";
import TrashIcon from "components/common/TrashIcon.vue";
import { supportsPlatform } from "js/commandDock";
import { isWidgetCommand } from "js/commandRules";
import CrontabSetting from "components/popup/CrontabSetting";

export default {
  setup() {
    return { homePins, toggleHomePin };
  },
  components: {
    TrashIcon,
    CrontabSetting,
  },
  props: {
    isActivated: Boolean,
    commandInfo: Object,
    isRunButtonVisible: Boolean,
  },
  emits: ["commandChanged", "menu"],
  watch: {
    menuOpen(value) {
      this.$emit("menu", value);
    },
  },
  data() {
    return {
      showCrontab: false,
      menuOpen: false,
    };
  },
  computed: {
    pinned() {
      return this.homePins.includes("cmd:" + this.featureCode);
    },
    isWidget() {
      return isWidgetCommand(this.commandInfo);
    },
    canShowWidget() {
      return (
        this.isWidget &&
        this.isActivated &&
        supportsPlatform(this.commandInfo.features)
      );
    },
    task() {
      return this.$root.nativeTasks[this.featureCode];
    },
    // 获取定时任务表达式
    cronExp() {
      return this.$root.nativeProfile.crontabs[this.featureCode];
    },
    // 命令未启用可以添加计划任务
    canAddCron() {
      return (
        !!this.task ||
        !!this.cronExp ||
        (!this.isWidget &&
          this.commandInfo.program !== "html" &&
          !!this.commandInfo.features.cmds[0]?.length)
      );
    },
    // 默认命令不可删除
    canEdit() {
      if (window.utools.isDev()) return true;
      return this.commandInfo.tags?.includes("默认") ? false : true;
    },
    featureCode() {
      return this.commandInfo.features.code;
    },
  },
  methods: {
    runCommand() {
      this.$emit("commandChanged", {
        type: "run",
        data: this.featureCode,
      });
    },
    removeCommand() {
      quickcommand.showConfirmBox("删除这个快捷命令").then((ok) => {
        if (!ok) return;
        this.$emit("commandChanged", {
          type: "remove",
          data: this.featureCode,
        });
      });
    },
    toggleCommandActivated() {
      this.$emit("commandChanged", {
        type: this.isActivated ? "disable" : "enable",
        data: this.featureCode,
      });
    },
    getRawCommand() {
      let command = window.lodashM.cloneDeep(this.commandInfo);
      command.features.explain = window.removeHtmlTags(
        command.features.explain
      );
      return forSharing(command);
    },
    // 导出到剪贴板
    exportCommandRaw() {
      const commandName = this.commandInfo.features.explain.replace(
        /<strong style=".*?">|<\/strong>/g,
        ""
      );
      utools.copyText(JSON.stringify(this.getRawCommand(), null, 4)) &&
        utools.showNotification(`「${commandName}」已复制到剪贴板`);
    },
    // 创建命令副本
    createCommandCopy() {
      this.$emit("commandChanged", {
        type: "createCopy",
        data: this.featureCode,
      });
    },
    // 导出到文件
    exportCommandFile() {
      window.saveFile(JSON.stringify(this.getRawCommand()), {
        title: "选择保存位置",
        defaultPath: `${window.removeHtmlTags(
          this.commandInfo.features.explain
        )}.json`,
        filters: [{ name: "json", extensions: ["json"] }],
      });
    },
    shareCommand() {
      this.exportCommandRaw();
      utools.shellOpenExternal("https://qc.qaz.ink/submit");
    },
  },
};
</script>

<style scoped>
.card-actions-menu {
  min-width: 100px;
}
.card-actions-menu :deep(.q-item__section--side) {
  padding-right: 10px;
}
.card-actions-menu :deep(.q-icon),
.card-actions-menu :deep(.trash-icon) {
  width: 16px;
  height: 16px;
  font-size: 16px;
}
.actions,
.secondary {
  z-index: 1;
  bottom: 6px;
  display: flex;
  align-items: center;
  height: 28px;
}
.actions {
  left: 10px;
}
.secondary {
  right: 10px;
  gap: 4px;
  opacity: 0;
  pointer-events: none;
}
@media (prefers-reduced-motion: no-preference) {
  .activation,
  .launch {
    transition: opacity 140ms ease, color 140ms ease;
  }
  .secondary {
    transform: translateY(3px);
    transition: opacity 90ms ease, transform 120ms ease;
  }
  .card-wrapper:is(:hover, :focus-within) .secondary,
  .secondary.visible {
    transform: translateY(0);
    transition-delay: 80ms;
  }
}
.card-wrapper:is(:hover, :focus-within) .secondary,
.secondary.visible {
  opacity: 1;
  pointer-events: auto;
}
.launch {
  font-size: 12px;
  font-weight: 500;
  border-radius: 7px;
  padding: 0 6px 0 2px;
  min-height: 26px;
  color: color-mix(in srgb, currentColor 82%, transparent);
}
.card-wrapper:is(:hover, :focus-within) .launch {
  color: var(--q-primary);
}
.body--dark .card-wrapper:is(:hover, :focus-within) .launch {
  color: color-mix(in srgb, var(--q-primary) 60%, white);
}
.launch :deep(.q-icon) {
  font-size: 18px;
  margin-right: 2px;
}
.secondary :deep(.q-icon) {
  font-size: 17px;
}
.secondary :deep(.on-left) {
  margin-right: 4px;
}
.state {
  font-size: 11px;
  opacity: 0.65;
  margin-left: 5px;
}
.schedule {
  left: 72px;
  bottom: 13px;
  z-index: 1;
}
</style>
