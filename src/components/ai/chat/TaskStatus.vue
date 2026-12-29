<template>
  <div class="task-status">
    <button
      class="summary row items-center no-wrap"
      :aria-expanded="open"
      @click="open = !open"
    >
      <q-icon name="checklist" size="17px" color="primary" />
      <strong v-if="task.plan.length">{{ done }}/{{ task.plan.length }}</strong>
      <span class="col ellipsis">{{ headline }}</span>
      <span class="muted"
        >{{ formatTaskDuration(task.ms) }} · {{ stats.tools }} 次工具调用</span
      >
      <q-icon :name="open ? 'expand_less' : 'expand_more'" size="16px" />
      <q-tooltip>任务计划、验收记录和请求统计</q-tooltip>
    </button>
    <section v-if="open" class="details">
      <div
        v-for="(step, i) in task.plan"
        :key="i"
        class="row items-center no-wrap q-mb-xs"
      >
        <q-icon
          :name="icons[step.status]"
          :color="colors[step.status]"
          class="q-mr-sm"
          size="16px"
        />
        <span>{{ step.title }}</span>
      </div>
      <div class="checks q-my-sm" v-if="checks">{{ checks }}</div>
      <div>
        请求 {{ stats.requests }} · 重试 {{ stats.retries }} · 压缩
        {{ stats.compressions }} · 工具失败 {{ stats.failures }}
      </div>
      <div class="muted">
        {{
          stats.reported
            ? "输入 " +
              stats.input +
              " · 输出 " +
              stats.output +
              " · 缓存命中 " +
              (stats.cacheReported ? stats.cached : "未报告") +
              " tokens（" +
              stats.reported +
              "/" +
              stats.requests +
              " 次返回用量）"
            : "服务未返回 Token 用量"
        }}
      </div>
      <div
        v-for="(t, i) in stats.trace"
        :key="i"
        class="trace row items-center no-wrap"
      >
        <q-icon
          :name="t.success ? 'check' : 'error_outline'"
          :color="t.success ? 'positive' : 'negative'"
        />
        <span class="col ellipsis">{{ t.name }}</span>
        <span v-if="t.input != null">{{ t.input }} ↑ {{ t.output }} ↓</span>
        <span>{{ formatTaskDuration(t.ms, true) }}</span>
      </div>
    </section>
  </div>
</template>
<script setup>
import { computed, ref } from "vue";
const { formatTaskDuration } = require("js/aiConversationUtils.js");
const props = defineProps({ task: { type: Object, required: true } });
const open = ref(false);
const stats = computed(() => props.task.stats);
const icons = {
  active: "pending",
  done: "check_circle",
  blocked: "error_outline",
  pending: "radio_button_unchecked",
};
const colors = {
  active: "primary",
  done: "positive",
  blocked: "negative",
  pending: "grey",
};
const done = computed(
  () => props.task.plan.filter((s) => s.status === "done").length
);
const checks = computed(() => Object.values(props.task.checks).join(" · "));
const headline = computed(() => {
  const { status, plan } = props.task;
  if (status === "cancelled") return "已停止";
  if (status === "stopped") return "执行中断";
  if (!status)
    return plan.find((s) => s.status === "active")?.title || "执行中";
  if (plan.length > done.value) return "计划有未完成项";
  return checks.value || "执行统计";
});
</script>
<style scoped>
.task-status {
  margin: 2px 12px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.summary {
  width: 100%;
  padding: 5px 8px;
  border: 0;
  color: inherit;
  background: color-mix(in srgb, var(--q-primary) 6%, transparent);
  cursor: pointer;
  border-radius: 8px;
  text-align: left;
  gap: 6px;
  font: inherit;
}
.summary:hover {
  background: color-mix(in srgb, var(--q-primary) 11%, transparent);
}
.muted {
  opacity: 0.73;
}
.details {
  max-height: 32vh;
  overflow: auto;
  padding: 8px 10px;
  overflow-wrap: anywhere;
}
.trace {
  gap: 8px;
  padding: 4px 0;
  border-bottom: 1px solid color-mix(in srgb, currentColor 8%, transparent);
}
.checks {
  font-weight: 600;
}
</style>
