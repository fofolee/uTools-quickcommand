<template>
  <div
    v-if="usage || summary"
    class="context-status row items-center no-wrap"
    role="status"
  >
    <q-spinner v-if="busy" color="primary" size="14px" />
    <q-circular-progress
      v-else-if="usage"
      size="14px"
      :thickness="0.25"
      :value="Math.min(percent, 100)"
      track-color="grey-5"
      :color="percent >= 80 ? 'warning' : 'primary'"
    />
    <span v-if="busy">正在用当前模型压缩上下文 · 第 {{ usage.part }} 段</span>
    <span v-else-if="usage?.state === 'failed'" class="text-negative"
      >压缩失败，已保留原记录</span
    >
    <span v-else-if="usage">
      {{ usage.state === "compressed" ? "已压缩" : "上下文" }}
      <template v-if="usage.before">{{ format(usage.before) }} → </template>
      {{ format(usage.used) }} / {{ format(usage.limit) }} · {{ percent }}%
      <q-tooltip
        >最近一次请求的估算输入量，包含工具和附件。约 80%
        时自动生成摘要，原对话仍可查看。</q-tooltip
      >
    </span>
    <q-space />
    <q-btn
      v-if="summary"
      flat
      dense
      no-caps
      size="sm"
      color="primary"
      icon="summarize"
      label="查看摘要"
    >
      <q-popup-proxy>
        <q-card
          class="q-pa-md"
          style="width: min(420px, 85vw); max-height: 55vh; overflow: auto"
        >
          <div class="text-subtitle2 q-mb-sm">上次压缩生成的摘要</div>
          <div
            class="text-body2"
            style="
              white-space: pre-wrap;
              overflow-wrap: anywhere;
              user-select: text;
            "
          >
            {{ summary }}
          </div>
        </q-card>
      </q-popup-proxy>
    </q-btn>
  </div>
</template>
<script setup>
import { computed } from "vue";
const props = defineProps({ usage: Object, summary: String });
const busy = computed(() => props.usage?.state === "compressing");
const percent = computed(() =>
  Math.round((100 * props.usage.used) / props.usage.limit)
);
const format = (n) =>
  n >= 1000000
    ? n / 1000000 + "M"
    : n >= 1000
    ? +(n / 1000).toFixed(1) + "K"
    : n;
</script>
<style scoped>
.context-status {
  gap: 6px;
  font-size: 12px;
  color: color-mix(in srgb, currentColor 75%, transparent);
  min-height: 24px;
  padding: 2px 16px;
  font-variant-numeric: tabular-nums;
}
</style>
