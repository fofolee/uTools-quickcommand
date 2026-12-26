<template>
  <q-card>
    <q-card-section class="text-h5 text-center">定时执行</q-card-section>
    <q-card-section class="q-py-none">
      <div class="text-caption">
        {{
          task
            ? "uTools 原生任务"
            : cronExp
            ? "本地任务，仅插件运行期间有效"
            : $root.supportsSchedules
            ? "由 uTools 调度，创建时需要确认"
            : "本地任务，仅插件运行期间有效"
        }}
      </div>
      <div v-if="task?.lastExecuteAt">
        上次执行 {{ new Date(task.lastExecuteAt).toLocaleString() }} ·
        {{ task.lastStatus === "success" ? "成功" : "失败" }}
      </div>
      <q-toggle
        v-if="$root.supportsSchedules && !task && !cronExp"
        v-model="once"
        label="仅执行一次"
      />
      <q-input
        v-if="once"
        type="datetime-local"
        v-model="date"
        :readonly="!!task"
        label="执行时间"
      />
    </q-card-section>
    <q-card-section v-if="!once" class="flex">
      <div
        v-for="item in Object.keys(cronDetail)"
        :key="item"
        class="q-pa-sm"
        :style="{
          width: '20%',
        }"
      >
        <q-input
          v-model="cronDetail[item].value"
          stack-label
          :readonly="!!task || !!cronExp"
          type="text"
          standout="bg-primary text-white"
          :label="cronDetail[item].label"
        >
        </q-input>
      </div>
    </q-card-section>
    <q-card-section v-if="!once" class="q-px-lg q-gutter-md">
      <div class="flex items-center">
        <div class="text-primary text-weight-bolder">表达式</div>
        <div class="q-px-sm">
          {{ cronConverted }}
        </div>
      </div>
      <div class="flex">
        <div class="text-primary text-weight-bolder">距下次</div>
        <div class="q-px-sm">
          {{ nextLeftTime }}
        </div>
      </div>
      <div class="flex">
        <div class="text-primary text-weight-bolder">下三次</div>
        <div v-for="time in nextTasks" :key="time" class="q-px-sm">
          {{ time }}
        </div>
      </div>
    </q-card-section>
    <q-card-actions align="right" class="q-px-lg">
      <q-btn
        flat
        color="grey"
        icon="arrow_back_ios_new"
        label="返回"
        v-close-popup
      />
      <q-btn flat color="info" icon="help" label="帮助" @click="showHelp" />
      <q-btn
        flat
        color="negative"
        icon="alarm_off"
        v-if="!!cronExp || task"
        :disable="busy"
        @click="delCrontab"
        label="禁用"
      />
      <q-btn
        flat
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
        min: { label: "分钟", value: "" },
        hour: { label: "小时", value: "" },
        day: { label: "天", value: "*" },
        month: { label: "月", value: "*" },
        week: { label: "星期", value: "*" },
      },
      busy: false,
      once: false,
      date: "",
      cronDetail: {},
      intervalId: null,
      nextLeftTime: null,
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
    cronConverted() {
      return window.lodashM
        .values(this.cronDetail)
        .map((x) => x.value)
        .join(" ");
    },
    cronJob() {
      try {
        return Cron(this.cronConverted);
      } catch (error) {
        return null;
      }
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
        this.nextLeftTime = this.formatDuring(this.cronJob?.msToNext());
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
