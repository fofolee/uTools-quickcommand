<template>
  <div class="run-list scroll">
    <div v-if="!runs.length" class="empty-list">
      <q-icon name="receipt_long" size="24px" class="q-mb-xs" />
      <div>暂无运行记录</div>
    </div>
    <button
      v-for="item in runs"
      :key="item.runId"
      type="button"
      class="run-item"
      :class="{ active: item.runId === selectedId }"
      @click="$emit('select', item.runId)"
    >
      <div class="row items-center no-wrap item-top">
        <q-spinner-dots
          v-if="item.status === 'running'"
          size="10px"
          color="primary"
          class="dot-spin"
        />
        <span v-else class="status-dot" :class="`dot-${item.status}`"></span>
        <span class="item-name ellipsis col">{{ item.name }}</span>
        <q-btn
          v-if="item.status === 'running'"
          flat
          round
          dense
          size="xs"
          color="negative"
          icon="stop_circle"
          class="stop-mini"
          aria-label="停止运行"
          @click.stop="$emit('stop', item.runId)"
        >
          <q-tooltip>停止运行</q-tooltip>
        </q-btn>
        <span v-else class="meta-dur">{{ formatDuration(item.durationMs) }}</span>
      </div>
      <div class="row items-center no-wrap item-meta">
        <span>{{ triggerLabel(item.trigger) }}</span>
        <span class="sep">·</span>
        <span class="meta-lang">{{ item.program }}</span>
        <q-space />
        <span class="meta-time">{{ formatClock(item.startedAt) }}</span>
      </div>
      <div v-if="item.error" class="item-error ellipsis">
        {{ item.error }}
      </div>
    </button>
  </div>
</template>

<script>
const TRIGGER_LABELS = {
  manual: "手动",
  schedule: "定时",
  mcp: "MCP",
  server: "服务",
  mainPush: "主框",
  widget: "组件",
  dock: "悬浮栏",
};

export default {
  name: "LogRunList",
  props: {
    runs: {
      type: Array,
      default: () => [],
    },
    selectedId: {
      type: String,
      default: "",
    },
  },
  emits: ["select", "stop"],
  methods: {
    triggerLabel(trigger) {
      return TRIGGER_LABELS[trigger] || trigger || "未知";
    },
    formatClock(ts) {
      if (!ts) return "";
      const d = new Date(ts);
      const now = new Date();
      const time = [d.getHours(), d.getMinutes(), d.getSeconds()]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
      if (d.toDateString() === now.toDateString()) return time;
      return `${d.getMonth() + 1}/${d.getDate()} ${time}`;
    },
    formatDuration(ms) {
      if (!ms || ms < 1000) return `${ms || 0}ms`;
      return `${(ms / 1000).toFixed(1)}s`;
    },
  },
};
</script>

<style scoped>
.run-list {
  width: 244px;
  flex: none;
  background: color-mix(in srgb, currentColor 3.5%, transparent);
  border-right: 1px solid var(--line, color-mix(in srgb, currentColor 9%, transparent));
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.empty-list {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  opacity: 0.48;
  font-size: 12px;
  padding: 28px 0;
}

.run-item {
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  border-radius: 8px;
  padding: 6px 8px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.run-item:hover {
  background: color-mix(in srgb, currentColor 5%, transparent);
}

.run-item.active {
  background: color-mix(in srgb, var(--q-primary) 13%, transparent);
  border-color: color-mix(in srgb, var(--q-primary) 28%, transparent);
}

.item-top {
  gap: 6px;
  min-height: 18px;
}

.dot-spin {
  flex: none;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
}

.dot-success {
  background: #22c55e;
}

.dot-error {
  background: #ef4444;
}

.dot-aborted {
  background: #9ca3af;
}

.dot-timeout {
  background: #f59e0b;
}

.item-name {
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.25;
}

.stop-mini {
  margin: -2px -3px -2px 0;
}

.item-meta {
  gap: 4px;
  font-size: 10.5px;
  opacity: 0.62;
  padding-left: 13px;
  line-height: 1.2;
}

.sep {
  opacity: 0.6;
}

.meta-lang {
  font-family: Consolas, Monaco, monospace;
  font-size: 10px;
}

.meta-time,
.meta-dur {
  font-size: 10px;
  opacity: 0.68;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.item-error {
  font-size: 11px;
  line-height: 1.25;
  padding-left: 13px;
  color: #e53935;
}

:global(.body--dark) .item-error {
  color: #f87171;
}
</style>
