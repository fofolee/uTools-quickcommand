<template>
  <q-card class="schedule">
    <q-card-section class="row items-center no-wrap">
      <q-icon name="alarm" size="24px" class="schedule-icon" />
      <div class="col q-mx-md overflow-hidden">
        <div class="text-h6">定时执行</div>
        <div class="muted ellipsis" :title="label">{{ label }}</div>
      </div>
      <div class="text-right">
        <span class="scheduler">{{
          nativeSchedule ? "uTools 调度" : "本地调度"
        }}</span>
        <div class="muted q-mt-xs">
          {{
            !nativeSchedule
              ? "仅在插件运行时有效"
              : task
              ? "已创建"
              : "启用时需在 uTools 中确认"
          }}
        </div>
      </div>
    </q-card-section>
    <q-separator />
    <q-card-section>
      <q-btn-toggle
        v-if="nativeSchedule && !task"
        v-model="once"
        spread
        unelevated
        no-caps
        class="mode q-mb-md"
        :options="[
          { label: '重复执行', value: false, icon: 'repeat' },
          { label: '仅执行一次', value: true, icon: 'event' },
        ]"
      />
      <q-input
        v-if="once"
        type="datetime-local"
        v-model="date"
        :readonly="!!task"
        label="执行时间"
        outlined
        stack-label
      />
      <template v-else>
        <div class="fields">
          <q-input
            v-for="(field, key) in cronDetail"
            :key="key"
            v-model="field.value"
            stack-label
            :readonly="!!task || !!cronExp"
            type="text"
            outlined
            :label="field.label"
            :placeholder="field.range"
          />
        </div>
        <div class="preview q-mt-md">
          <div class="row items-center no-wrap">
            <span class="muted">Cron 表达式</span>
            <code class="col text-right">{{ previewExpression }}</code>
          </div>
          <q-separator class="q-my-sm" />
          <template v-if="nextTasks?.length">
            <div class="row items-center justify-between">
              <span class="muted">距下次执行</span>
              <span class="text-weight-medium">{{ nextLeftTime }}</span>
            </div>
            <div class="row justify-between q-mt-xs">
              <span class="muted">接下来三次</span>
              <div class="text-right">
                <div v-for="time in nextTasks" :key="time">{{ time }}</div>
              </div>
            </div>
          </template>
          <div v-else class="examples muted">
            <div>
              <q-icon name="info_outline" size="16px" class="q-mr-xs" />
              {{
                incomplete
                  ? "填完时间即可预览，星号（*）表示任意值"
                  : "未找到下次执行时间，请检查表达式"
              }}
            </div>
            <div class="row justify-between">
              <span>每天 09:00</span><code>0 9 * * *</code>
            </div>
            <div class="row justify-between">
              <span>周一至周五 18:30</span><code>30 18 * * 1-5</code>
            </div>
          </div>
        </div>
      </template>
      <div v-if="task?.lastExecuteAt" class="muted q-mt-sm">
        上次执行 {{ new Date(task.lastExecuteAt).toLocaleString() }} ·
        {{ task.lastStatus === "success" ? "成功" : "失败" }}
      </div>
    </q-card-section>
    <q-card-actions class="q-px-md q-pt-none q-pb-md">
      <q-btn flat dense icon="help_outline" label="帮助" @click="showHelp" />
      <q-space />
      <q-btn flat label="返回" v-close-popup />
      <q-btn
        flat
        :color="$q.dark.isActive ? 'red-4' : 'negative'"
        icon="alarm_off"
        v-if="!!cronExp || task"
        :disable="busy"
        @click="delCrontab"
        label="禁用"
      />
      <q-btn
        unelevated
        no-caps
        color="primary"
        icon="alarm_on"
        v-if="!task && (!cronExp || $root.supportsSchedules)"
        :loading="busy"
        @click="addCrontab"
        :label="cronExp ? '迁移到 uTools' : '启用'"
      />
    </q-card-actions>
  </q-card>
</template>

<script>
import Cron from "croner";

export default {
  data() {
    return {
      default: {
        min: { label: "分钟", range: "0–59", value: "" },
        hour: { label: "小时", range: "0–23", value: "" },
        day: { label: "天", value: "*" },
        month: { label: "月", value: "*" },
        week: { label: "星期", value: "*" },
      },
      busy: false,
      once: false,
      date: "",
      cronDetail: {},
      intervalId: null,
      now: Date.now(),
    };
  },
  props: {
    task: Object,
    code: String,
    label: String,
    cronExp: String,
  },
  computed: {
    nativeSchedule() {
      return !!this.task || (!this.cronExp && this.$root.supportsSchedules);
    },
    fieldValues() {
      return Object.values(this.cronDetail).map((field) => field.value);
    },
    incomplete() {
      return this.fieldValues.some((value) => !value);
    },
    previewExpression() {
      return this.fieldValues.map((value) => value || "–").join(" ");
    },
    cronConverted() {
      return this.fieldValues.join(" ");
    },
    cronJob() {
      try {
        return Cron(this.cronConverted);
      } catch (error) {
        return null;
      }
    },
    nextLeftTime() {
      return this.formatDuring(this.cronJob?.msToNext(new Date(this.now)));
    },
    nextTasks() {
      return this.cronJob
        ?.enumerate(3, new Date(this.now))
        ?.map((x) => x?.toLocaleString());
    },
  },
  methods: {
    formatDuring(ms) {
      if (!ms) return;
      let days = parseInt(ms / (1000 * 60 * 60 * 24));
      let hours = parseInt((ms % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      let minutes = parseInt((ms % (1000 * 60 * 60)) / (1000 * 60));
      let seconds = Math.floor((ms % (1000 * 60)) / 1000);
      return (
        days + " 天 " + hours + " 小时 " + minutes + " 分钟 " + seconds + " 秒 "
      );
    },
    refreshTime() {
      if (!!this.intervalId) return;
      this.intervalId = setInterval(() => {
        this.now = Date.now();
        if (this.task) this.$root.refreshSchedules();
      }, 1000);
    },
    showHelp() {
      window.showUb.help("#Q0e7s");
    },
    initValue() {
      this.cronDetail = window.lodashM.cloneDeep(this.default);
      this.once = typeof this.task?.trigger === "number";
      if (this.once) {
        const time = new Date(this.task.trigger);
        this.date = new Date(+time - time.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
        return;
      }
      const cron = this.task?.trigger?.cron || this.cronExp;
      if (!cron) return;
      let splited = cron.split(" ");
      Object.keys(this.cronDetail).forEach((key, index) => {
        this.cronDetail[key].value = splited[index];
      });
    },
    async addCrontab() {
      const time = Date.parse(this.date);
      if (this.once ? !(time > Date.now()) : !this.cronJob)
        return quickcommand.showMessageBox(
          this.once ? "请选择未来时间" : "请检查 Cron 表达式",
          "error"
        );
      this.busy = true;
      try {
        await this.$root.addSchedule(
          this.code,
          this.label,
          this.once ? time : { cron: this.cronConverted }
        );
        quickcommand.showMessageBox("定时任务已启用");
      } catch (error) {
        quickcommand.showMessageBox(String(error.message || error), "error");
      } finally {
        this.busy = false;
      }
    },
    delCrontab() {
      try {
        this.$root.deleteSchedule(this.code);
        this.once = false;
        this.cronDetail = window.lodashM.cloneDeep(this.default);
        quickcommand.showMessageBox("定时任务已禁用");
      } catch (error) {
        quickcommand.showMessageBox(String(error.message || error), "error");
      }
    },
  },
  mounted() {
    this.initValue();
    this.refreshTime();
  },
  unmounted() {
    clearInterval(this.intervalId);
    this.intervalId = null;
  },
};
</script>

<style scoped>
.schedule {
  width: 510px;
  border-radius: 14px;
}
.schedule-icon,
.scheduler {
  color: var(--q-primary);
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
}
.body--dark .schedule-icon,
.body--dark .scheduler {
  color: color-mix(in srgb, var(--q-primary) 58%, white);
}
.schedule-icon {
  padding: 10px;
  border-radius: 12px;
}
.scheduler {
  display: inline-block;
  padding: 3px 10px;
  border-radius: 16px;
  font-weight: 500;
  font-size: 13px;
}
.muted {
  font-size: 13px;
  opacity: 0.72;
}
.mode,
.preview {
  border-radius: 9px;
  background: var(--transparent-bg-color);
}
.mode {
  padding: 3px;
}
.mode :deep(.q-btn) {
  border-radius: 7px;
}
.fields {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
}
.preview {
  padding: 12px 16px;
  font-variant-numeric: tabular-nums;
  line-height: 1.65;
}
.examples {
  min-height: 97px;
  display: grid;
  align-content: space-between;
}
.fields :deep(.q-field__control) {
  border-radius: 8px;
}
.fields :deep(.q-field__control::before) {
  border-color: rgba(0, 0, 0, 0.22);
}
.fields :deep(.q-field--dark .q-field__control::before) {
  border-color: rgba(255, 255, 255, 0.3);
}
.preview code {
  font-size: 15px;
  word-spacing: 4px;
  overflow-wrap: anywhere;
}
</style>
