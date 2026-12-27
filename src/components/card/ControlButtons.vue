<template>
  <div>
    <!-- 开关按钮 -->
    <div class="absolute" style="z-index: 1; right: 10px; top: 14px">
      <q-toggle
        :model-value="isActivated"
        :aria-label="isActivated ? '停用命令' : '启用命令'"
        color="primary"
        @click="toggleCommandActivated"
        size="sm"
      />
    </div>

    <!-- 控制按钮组 -->
    <div
      class="absolute control-buttons"
      style="z-index: 1; right: 10px; bottom: 10px"
    >
      <q-btn
        v-if="isRunButtonVisible"
        dense
        flat
        icon="play_arrow"
        label="运行"
        color="primary"
        class="launch"
        @click="runCommand"
      />
      <q-btn
        flat
        dense
        round
        size="11px"
        icon="edit"
        aria-label="编辑命令"
        @click="$emit('commandChanged', { type: 'edit', data: featureCode })"
        ><q-tooltip>编辑命令</q-tooltip></q-btn
      >
      <q-btn
        v-if="canEdit"
        dense
        flat
        round
        :color="!!cronExp || !!task ? 'amber' : undefined"
        :icon="!!cronExp || !!task ? 'timer' : 'more_horiz'"
        aria-label="更多操作"
        size="12px"
      >
        <q-menu transition-show="jump-down" transition-hide="jump-up">
          <q-list style="min-width: 100px" dense>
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
                ><q-icon name="delete_outline" /></q-item-section
              ><q-item-section>删除命令</q-item-section></q-item
            >
          </q-list>
        </q-menu>
      </q-btn>
    </div>
    <!-- 定时任务设置对话框 -->
    <q-dialog v-model="showCrontab">
      <CrontabSetting
        :cronExp="cronExp"
        :task="task"
        :code="featureCode"
        :label="commandInfo.features.cmds[0]"
      />
    </q-dialog>
  </div>
</template>

<script>
import CrontabSetting from "components/popup/CrontabSetting";

export default {
  components: {
    CrontabSetting,
  },
  props: {
    isActivated: Boolean,
    commandInfo: Object,
    isRunButtonVisible: Boolean,
  },
  emits: ["commandChanged"],
  data() {
    return {
      showCrontab: false,
    };
  },
  computed: {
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
        (this.commandInfo.program !== "html" &&
          !!this.commandInfo.features.cmds[0].length)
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
      return command;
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
.control-buttons {
  display: flex;
  gap: 2px;
  align-items: center;
}
.launch {
  border-radius: 8px;
  padding: 3px 8px;
  background: color-mix(in srgb, var(--q-primary) 11%, transparent);
  font-size: 12px;
}
.launch :deep(.q-icon) {
  margin-right: 2px;
  font-size: 16px;
}
</style>
