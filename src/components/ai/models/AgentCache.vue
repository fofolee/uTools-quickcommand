<template>
  <section class="cache">
    <div class="row items-center no-wrap">
      <strong>本机占用</strong>
      <b class="text-primary q-ml-sm">{{ size(total) }}</b>
      <q-space />
      <q-btn
        flat
        round
        dense
        size="sm"
        icon="refresh"
        aria-label="刷新缓存占用"
        @click="refresh"
      >
        <q-tooltip>重新计算占用</q-tooltip>
      </q-btn>
    </div>
    <div class="meter">
      <i
        v-for="row in rows"
        :key="row.id"
        :style="{
          background: row.color,
          width: (total ? (100 * row.bytes) / total : 0) + '%',
        }"
      />
    </div>
    <label
      v-for="row in rows"
      :key="row.id"
      class="cache-row row no-wrap items-center"
      :class="{ empty: !row.count }"
    >
      <q-checkbox
        dense
        size="sm"
        v-model="selected"
        :val="row.id"
        :disable="!row.count"
        :aria-label="row.title"
      />
      <i class="dot" :style="{ background: row.color }" />
      <div class="col">
        <div>
          {{ row.title }} <span class="muted">· {{ row.count }} 项</span>
        </div>
        <div class="hint muted">{{ row.note }}</div>
      </div>
      <span>{{ size(row.bytes) }}</span>
    </label>
    <div class="row items-center no-wrap q-mt-xs">
      <span
        role="status"
        class="hint col"
        :class="error ? 'text-negative' : 'muted'"
        >{{
          error || notice || "只清理本机，保留对话、模型配置和已保存的命令。"
        }}</span
      >
      <q-btn
        dense
        unelevated
        color="primary"
        size="12px"
        class="q-px-sm"
        :disable="!chosen.length"
        :label="'清理所选 · ' + size(amount)"
        @click="confirm = true"
      />
    </div>
    <q-dialog v-model="confirm">
      <q-card class="q-pa-md" style="width: 360px">
        <strong>清理本机 AI 缓存？</strong>
        <p class="q-my-sm">
          将删除所有对话中的{{ chosen.map((r) => r.title).join("、") }}，共
          {{ size(amount) }}。清理立即生效，无法撤销。
        </p>
        <p v-if="selected.includes('drafts')" class="text-negative">
          未保存的脚本、编排和撤销记录会丢失。请先保存需要的草稿。
        </p>
        <p v-if="selected.includes('checkpoints')" class="text-negative">
          将删除中断任务的本机恢复信息。
        </p>
        <div class="row justify-end q-gutter-sm">
          <q-btn flat label="取消" v-close-popup />
          <q-btn unelevated color="negative" label="确认清理" @click="clean" />
        </div>
      </q-card>
    </q-dialog>
  </section>
</template>
<script setup>
import { computed, ref } from "vue";
const local = require("js/ai/localAgent");
const definitions = [
  [
    "artifacts",
    "工具输出缓存",
    "暂存较长的输出，方便在同一对话中再次查看，保留 7 天，最多 128 MB",
    "#4688cf",
  ],
  [
    "traces",
    "执行轨迹",
    "请求明细、代码差异和诊断，保留 30 天，最多 32 MB",
    "#8e6dc9",
  ],
  [
    "checkpoints",
    "任务检查点",
    "中断任务的最近进度，完成后自动移除",
    "#e39b41",
  ],
  ["drafts", "本机草稿", "脚本、编排和撤销记录，不自动过期", "#29a48d"],
];
const stats = ref({}),
  selected = ref(["artifacts", "traces"]),
  error = ref(""),
  notice = ref(""),
  confirm = ref(false);
const rows = computed(() =>
  definitions.map(([id, title, note, color]) => ({
    id,
    title,
    note,
    color,
    count: 0,
    bytes: 0,
    ...stats.value[id],
  }))
);
const chosen = computed(() =>
  rows.value.filter((r) => r.count && selected.value.includes(r.id))
);
const sum = (list) => list.reduce((n, r) => n + r.bytes, 0);
const total = computed(() => sum(rows.value)),
  amount = computed(() => sum(chosen.value));
function size(bytes) {
  if (bytes < 1024) return bytes + " B";
  return bytes < 1048576
    ? (bytes / 1024).toFixed(1) + " KB"
    : (bytes / 1048576).toFixed(2) + " MB";
}
function refresh() {
  error.value = notice.value = "";
  try {
    stats.value = local.usage();
  } catch {
    error.value = "无法读取缓存，请检查目录权限或重新打开插件。";
  }
}
function clean() {
  confirm.value = false;
  const before = total.value;
  try {
    local.clear(chosen.value.map((r) => r.id));
    refresh();
    selected.value = ["artifacts", "traces"];
    if (!error.value)
      notice.value = "已释放 " + size(Math.max(0, before - total.value));
  } catch {
    refresh();
    error.value = "部分缓存未能清理，请检查目录权限。";
  }
}
refresh();
</script>
<style scoped>
.cache {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
strong {
  font-size: 14px;
}
b {
  font-size: 16px;
}
.meter {
  display: flex;
  height: 6px;
  border-radius: 5px;
  overflow: hidden;
  background: var(--line);
  margin: 6px 0;
}
.cache-row {
  gap: 8px;
  min-height: 46px;
  cursor: pointer;
  border-bottom: 1px solid var(--line);
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.empty {
  cursor: default;
}
.hint {
  font-size: 11px;
  line-height: 1.4;
}
.muted {
  opacity: 0.68;
}
</style>
