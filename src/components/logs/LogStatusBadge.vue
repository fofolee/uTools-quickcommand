<template>
  <span v-if="type === 'status'" class="qc-log-badge" :class="`status-${value}`">
    <q-spinner-dots v-if="value === 'running'" size="10px" />
    <span v-else class="status-dot"></span>
    {{ statusMeta.label }}
  </span>
  <span v-else class="qc-trigger-badge">
    <q-icon :name="triggerMeta.icon" size="11px" />
    {{ triggerMeta.label }}
  </span>
</template>

<script>
const STATUS_MAP = {
  running: { label: "运行中" },
  success: { label: "成功" },
  error: { label: "失败" },
  aborted: { label: "已终止" },
  timeout: { label: "超时" },
};

const TRIGGER_MAP = {
  manual: { label: "手动", icon: "touch_app" },
  schedule: { label: "定时", icon: "schedule" },
  mcp: { label: "MCP", icon: "smart_toy" },
  server: { label: "服务", icon: "api" },
  mainPush: { label: "主框", icon: "search" },
  widget: { label: "组件", icon: "widgets" },
  dock: { label: "悬浮栏", icon: "picture_in_picture_alt" },
};

export default {
  name: "LogStatusBadge",
  props: {
    type: {
      type: String,
      default: "status",
    },
    value: {
      type: String,
      default: "",
    },
  },
  computed: {
    statusMeta() {
      return STATUS_MAP[this.value] || { label: this.value || "未知" };
    },
    triggerMeta() {
      return TRIGGER_MAP[this.value] || { label: this.value || "未知", icon: "bolt" };
    },
  },
};
</script>

<style scoped>
.qc-log-badge,
.qc-trigger-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  line-height: 1;
  padding: 3px 7px;
  border-radius: 999px;
  white-space: nowrap;
  font-weight: 500;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: none;
}

.qc-trigger-badge {
  opacity: 0.78;
  background: color-mix(in srgb, currentColor 6%, transparent);
}

.status-running {
  color: var(--q-primary);
  background: color-mix(in srgb, var(--q-primary) 13%, transparent);
}

.status-success {
  color: #16a34a;
  background: rgba(22, 163, 74, 0.12);
}

.status-error {
  color: #e53935;
  background: rgba(229, 57, 53, 0.12);
}

.status-aborted {
  color: #78716c;
  background: rgba(120, 113, 108, 0.14);
}

.status-timeout {
  color: #d97706;
  background: rgba(217, 119, 6, 0.14);
}

:global(.body--dark) .status-success {
  color: #4ade80;
  background: rgba(74, 222, 128, 0.14);
}

:global(.body--dark) .status-error {
  color: #f87171;
  background: rgba(248, 113, 113, 0.15);
}

:global(.body--dark) .status-aborted {
  color: #a8a29e;
  background: rgba(168, 162, 158, 0.16);
}

:global(.body--dark) .status-timeout {
  color: #fbbf24;
  background: rgba(251, 191, 36, 0.15);
}
</style>
