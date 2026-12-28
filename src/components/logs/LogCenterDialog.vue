<template>
  <q-card class="log-center">
    <header class="lc-header row items-center no-wrap">
      <q-icon name="receipt_long" size="20px" color="primary" />
      <strong class="header-title">日志中心</strong>
      <div class="stat-chips row items-center no-wrap">
        <button
          type="button"
          class="chip"
          :class="{ active: filter.status === 'all' }"
          @click="setFilter({ status: 'all' })"
        >
          共 {{ stats.total }}
        </button>
        <button
          v-if="stats.activeCount"
          type="button"
          class="chip chip-running"
          :class="{ active: filter.status === 'running' }"
          @click="setFilter({ status: 'running' })"
        >
          运行中 {{ stats.activeCount }}
        </button>
        <button
          v-if="stats.byStatus.error"
          type="button"
          class="chip chip-error"
          :class="{ active: filter.status === 'error' }"
          @click="setFilter({ status: 'error' })"
        >
          失败 {{ stats.byStatus.error }}
        </button>
      </div>
      <q-space />
      <div class="header-tools row items-center no-wrap">
        <q-btn
          flat
          round
          dense
          size="sm"
          icon="speaker_notes_off"
          :color="disabledCodes.length ? 'warning' : undefined"
          aria-label="已禁用日志的命令"
        >
          <q-tooltip>
            {{
              disabledCodes.length
                ? `已禁用日志（${disabledCodes.length}）`
                : "已禁用日志的命令"
            }}
          </q-tooltip>
          <q-menu anchor="bottom right" self="top right" class="disabled-menu">
            <div class="disabled-menu-head">已禁用日志的命令</div>
            <div v-if="!disabledCodes.length" class="disabled-menu-empty">
              暂无禁用日志的命令
            </div>
            <div
              v-for="code in disabledCodes"
              :key="code"
              class="disabled-menu-item row items-center no-wrap"
            >
              <span class="ellipsis col">{{ commandNameOf(code) }}</span>
              <q-btn
                flat
                dense
                no-caps
                size="xs"
                color="primary"
                label="恢复"
                @click="toggleCommandLog(code, false)"
              />
            </div>
          </q-menu>
        </q-btn>
        <q-btn flat round dense size="sm" icon="refresh" @click="refresh">
          <q-tooltip>刷新</q-tooltip>
        </q-btn>
        <q-btn flat round dense size="sm" icon="folder_open" @click="openLogDir">
          <q-tooltip>打开日志目录</q-tooltip>
        </q-btn>
        <q-btn flat round dense size="sm" icon="delete_sweep" @click="confirmClear">
          <q-tooltip>清空历史日志</q-tooltip>
        </q-btn>
        <q-btn flat round dense size="sm" icon="close" v-close-popup aria-label="关闭" />
      </div>
    </header>

    <div class="lc-filters row items-center no-wrap">
      <q-input
        :model-value="filter.keyword"
        @update:model-value="setFilter({ keyword: $event })"
        dense
        borderless
        clearable
        debounce="180"
        placeholder="搜索命令名 / code / 错误摘要"
        class="col search-pill"
      >
        <template #prepend>
          <q-icon name="search" size="15px" />
        </template>
      </q-input>
      <div class="status-seg row items-center no-wrap">
        <button
          v-for="opt in statusTabs"
          :key="opt.value"
          type="button"
          class="seg-tab"
          :class="{ active: filter.status === opt.value }"
          @click="setFilter({ status: opt.value })"
        >
          {{ opt.label }}
        </button>
      </div>
      <q-select
        :model-value="filter.trigger"
        @update:model-value="setFilter({ trigger: $event || [] })"
        :options="triggerOptions"
        emit-value
        map-options
        multiple
        dense
        borderless
        options-dense
        :display-value="triggerDisplayValue"
        class="trigger-select"
      >
        <template #option="{ itemProps, opt, selected, toggleOption }">
          <q-item v-bind="itemProps" dense>
            <q-item-section side>
              <q-checkbox
                :model-value="selected"
                dense
                size="xs"
                @update:model-value="toggleOption(opt)"
              />
            </q-item-section>
            <q-item-section>
              <q-item-label>{{ opt.label }}</q-item-label>
            </q-item-section>
          </q-item>
        </template>
      </q-select>
    </div>

    <div class="lc-body row no-wrap">
      <LogRunList
        :runs="runs"
        :selected-id="selectedRunId"
        @select="selectRun"
        @stop="stopRun"
      />

      <section class="lc-detail column">
        <template v-if="detail">
          <div class="detail-head">
            <div class="row items-center no-wrap detail-top-row">
              <strong class="detail-name ellipsis">{{ detail.name }}</strong>
              <LogStatusBadge type="status" :value="detail.status" />
              <LogStatusBadge type="trigger" :value="detail.trigger" />
              <q-space />
              <div class="detail-actions row items-center no-wrap">
                <q-btn
                  v-if="detail.status === 'running'"
                  unelevated
                  no-caps
                  dense
                  size="sm"
                  icon="stop_circle"
                  label="停止运行"
                  class="soft-btn soft-danger"
                  @click="stopRun(detail.runId)"
                />
                <q-btn
                  v-if="canActOnCommand"
                  flat
                  round
                  dense
                  size="sm"
                  icon="play_arrow"
                  aria-label="重新运行"
                  @click="$emit('action', { type: 'run', code: detail.code })"
                >
                  <q-tooltip>重新运行</q-tooltip>
                </q-btn>
                <q-btn
                  v-if="canActOnCommand"
                  flat
                  round
                  dense
                  size="sm"
                  icon="edit"
                  aria-label="编辑命令"
                  @click="$emit('action', { type: 'edit', code: detail.code })"
                >
                  <q-tooltip>编辑命令</q-tooltip>
                </q-btn>
                <q-btn
                  v-if="detail.status === 'error' || detail.status === 'timeout'"
                  unelevated
                  no-caps
                  dense
                  size="sm"
                  icon="auto_awesome"
                  label="AI 诊断"
                  class="soft-btn soft-primary"
                  @click="diagnoseWithAI"
                />
                <q-btn
                  v-if="detail.code"
                  flat
                  round
                  dense
                  size="sm"
                  :color="isDetailLogDisabled ? 'warning' : undefined"
                  :icon="isDetailLogDisabled ? 'speaker_notes_off' : 'speaker_notes'"
                  :aria-label="isDetailLogDisabled ? '恢复记录此命令日志' : '禁用此命令日志'"
                  @click="toggleCommandLog(detail.code, !isDetailLogDisabled)"
                >
                  <q-tooltip>{{
                    isDetailLogDisabled
                      ? "已禁用此命令日志，点击恢复记录"
                      : "禁用此命令后续运行日志"
                  }}</q-tooltip>
                </q-btn>
                <q-btn
                  v-if="detail.status !== 'running'"
                  flat
                  round
                  dense
                  size="sm"
                  icon="delete_outline"
                  aria-label="删除记录"
                  @click="deleteRun(detail.runId)"
                >
                  <q-tooltip>删除记录</q-tooltip>
                </q-btn>
              </div>
            </div>
            <div class="detail-meta row items-center no-wrap">
              <span>{{ detail.program }}</span>
              <template v-if="detail.code">
                <span class="dot">·</span>
                <span class="mono">{{ detail.code }}</span>
              </template>
              <span class="dot">·</span>
              <span>{{ detail.durationMs || 0 }}ms</span>
              <template v-if="detail.exitCode !== null && detail.exitCode !== undefined">
                <span class="dot">·</span>
                <span :class="{ 'text-negative': detail.exitCode !== 0 }">
                  退出码 {{ detail.exitCode }}
                </span>
              </template>
              <template v-if="detail.inputPreview">
                <span class="dot">·</span>
                <span class="ellipsis input-preview" :title="detail.inputPreview">
                  输入：{{ detail.inputPreview }}
                </span>
              </template>
            </div>
          </div>

          <LogStreamView :detail="detail" />
        </template>
        <div v-else class="detail-empty col flex flex-center column">
          <q-icon name="manage_search" size="32px" class="q-mb-xs" />
          <div>选择一条运行记录查看详细日志</div>
        </div>
      </section>
    </div>
  </q-card>
</template>

<script>
import { useCommandManager } from "js/commandManager.js";
import { useRunLogStore, buildDiagnosePrompt } from "js/runLogStore.js";
import LogRunList from "./LogRunList.vue";
import LogStreamView from "./LogStreamView.vue";
import LogStatusBadge from "./LogStatusBadge.vue";

export default {
  name: "LogCenterDialog",
  components: {
    LogRunList,
    LogStreamView,
    LogStatusBadge,
  },
  emits: ["action"],
  data() {
    return {
      logStore: useRunLogStore(),
      commandManager: useCommandManager(),
      statusTabs: [
        { label: "全部", value: "all" },
        { label: "失败", value: "error" },
        { label: "运行中", value: "running" },
        { label: "成功", value: "success" },
      ],
      triggerOptions: [
        { label: "手动", value: "manual" },
        { label: "定时", value: "schedule" },
        { label: "MCP", value: "mcp" },
        { label: "后台服务", value: "server" },
        { label: "主框推送", value: "mainPush" },
        { label: "桌面组件", value: "widget" },
      ],
    };
  },
  computed: {
    runs() {
      return this.logStore.state.runs;
    },
    stats() {
      return this.logStore.state.stats;
    },
    filter() {
      return this.logStore.state.filter;
    },
    selectedRunId() {
      return this.logStore.state.selectedRunId;
    },
    detail() {
      return this.logStore.state.selectedDetail;
    },
    canActOnCommand() {
      const code = this.detail?.code;
      return !!code && !!this.commandManager.state.allQuickCommands[code];
    },
    disabledCodes() {
      return this.logStore.state.disabledCodes || [];
    },
    isDetailLogDisabled() {
      return this.logStore.isCommandLogDisabled(this.detail?.code);
    },
    triggerDisplayValue() {
      const selected = Array.isArray(this.filter.trigger) ? this.filter.trigger : [];
      if (!selected.length) return "全部来源";
      if (selected.length === 1) {
        return (
          this.triggerOptions.find((opt) => opt.value === selected[0])?.label ||
          selected[0]
        );
      }
      return `来源(${selected.length})`;
    },
  },
  mounted() {
    this.logStore.refresh();
  },
  methods: {
    refresh() {
      this.logStore.refresh();
    },
    selectRun(runId) {
      this.logStore.selectRun(runId);
    },
    setFilter(patch) {
      this.logStore.setFilter(patch);
    },
    stopRun(runId) {
      this.logStore.stopRun(runId);
    },
    deleteRun(runId) {
      this.logStore.deleteRun(runId);
    },
    openLogDir() {
      this.logStore.openLogDir();
    },
    confirmClear() {
      quickcommand.showConfirmBox("确定清空所有已结束的历史运行日志吗？").then(() => {
        this.logStore.clearRuns();
        quickcommand.showMessageBox("已清空历史日志");
      });
    },
    diagnoseWithAI() {
      const prompt = buildDiagnosePrompt(this.detail);
      if (!prompt) return;
      this.$emit("action", { type: "diagnose-ai", prompt, code: this.detail?.code });
    },
    commandNameOf(code) {
      return (
        this.commandManager.state.allQuickCommands[code]?.features?.explain ||
        (code === "__server__" ? "快捷命令后台服务" : code)
      );
    },
    toggleCommandLog(code, disabled) {
      this.logStore.setCommandLogDisabled(this.$root, code, disabled);
      quickcommand.showMessageBox(
        disabled ? "已禁用该命令后续日志记录" : "已恢复该命令日志记录"
      );
    },
  },
};
</script>

<style scoped>
.log-center {
  width: min(820px, 94vw);
  height: min(540px, 86vh);
  max-width: none;
  border-radius: 18px;
  background: var(--utools-bg-color);
  --wash: color-mix(in srgb, currentColor 5%, transparent);
  --line: color-mix(in srgb, currentColor 9%, transparent);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-size: 13px;
}

.lc-header {
  flex: none;
  padding: 10px 14px;
  gap: 10px;
  border-bottom: 1px solid var(--line);
}

.header-title {
  font-size: 15px;
  font-weight: 600;
}

.header-tools {
  gap: 2px;
}

.stat-chips {
  gap: 5px;
}

.chip {
  border: 1px solid transparent;
  cursor: pointer;
  color: inherit;
  font-size: 11px;
  line-height: 1;
  padding: 4px 8px;
  border-radius: 999px;
  background: var(--wash);
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.chip:hover {
  background: color-mix(in srgb, currentColor 9%, transparent);
}

.chip.active {
  border-color: color-mix(in srgb, currentColor 20%, transparent);
  font-weight: 600;
}

.chip-running {
  color: var(--q-primary);
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
}

.chip-error {
  color: #e53935;
  background: rgba(229, 57, 53, 0.12);
}

:global(.body--dark) .chip-error {
  color: #f87171;
  background: rgba(248, 113, 113, 0.16);
}

.lc-filters {
  flex: none;
  height: 40px;
  padding: 0 12px;
  gap: 8px;
  border-bottom: 1px solid var(--line);
}

.search-pill {
  background: var(--wash);
  border-radius: 8px;
  padding: 0 8px;
  height: 28px;
  font-size: 12px;
}

.search-pill:focus-within {
  box-shadow: inset 0 0 0 1px var(--q-primary);
}

.search-pill :deep(.q-field__control),
.search-pill :deep(.q-field__marginal) {
  height: 28px;
  min-height: 28px;
}

.status-seg {
  background: var(--wash);
  border-radius: 8px;
  padding: 2px;
  gap: 2px;
}

.seg-tab {
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 11px;
  line-height: 1;
  padding: 5px 8px;
  border-radius: 6px;
  cursor: pointer;
  opacity: 0.72;
  white-space: nowrap;
}

.seg-tab:hover {
  opacity: 1;
}

.seg-tab.active {
  background: color-mix(in srgb, var(--q-primary) 16%, transparent);
  color: var(--q-primary);
  opacity: 1;
  font-weight: 600;
}

.trigger-select {
  width: 94px;
  height: 28px;
  padding: 0 6px 0 9px;
  border-radius: 8px;
  background: var(--wash);
  font-size: 11.5px;
}

.trigger-select :deep(.q-field__control),
.trigger-select :deep(.q-field__marginal),
.trigger-select :deep(.q-field__native) {
  height: 28px;
  min-height: 28px;
  padding-top: 0;
  padding-bottom: 0;
}

.lc-body {
  flex: 1;
  min-height: 0;
}

.lc-detail {
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.detail-head {
  flex: none;
  padding: 8px 10px 6px 12px;
  border-bottom: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.detail-top-row {
  gap: 6px;
  min-height: 26px;
}

.detail-name {
  font-size: 13.5px;
  font-weight: 600;
  max-width: 240px;
}

.detail-actions {
  gap: 3px;
}

.soft-btn {
  border-radius: 999px;
  padding: 0 9px;
  height: 24px;
  min-height: 24px;
  font-size: 11px;
  font-weight: 500;
}

.soft-danger {
  color: #e53935;
  background: rgba(229, 57, 53, 0.12);
}

.soft-danger:hover {
  background: rgba(229, 57, 53, 0.2);
}

.soft-primary {
  color: var(--q-primary);
  background: color-mix(in srgb, var(--q-primary) 13%, transparent);
}

.soft-primary:hover {
  background: color-mix(in srgb, var(--q-primary) 22%, transparent);
}

:global(.body--dark) .soft-danger {
  color: #f87171;
  background: rgba(248, 113, 113, 0.16);
}

.detail-meta {
  gap: 5px;
  font-size: 11px;
  opacity: 0.64;
  min-width: 0;
}

.dot {
  opacity: 0.55;
}

.mono {
  font-family: Consolas, Monaco, monospace;
  font-size: 10.5px;
}

.input-preview {
  min-width: 0;
}

.detail-empty {
  opacity: 0.48;
  font-size: 12.5px;
}

:global(.disabled-menu) {
  min-width: 220px;
  max-width: 280px;
  padding: 6px;
  border-radius: 12px;
}

.disabled-menu-head {
  font-size: 11.5px;
  font-weight: 600;
  opacity: 0.72;
  padding: 4px 6px 6px;
}

.disabled-menu-empty {
  font-size: 12px;
  opacity: 0.55;
  padding: 10px 6px;
  text-align: center;
}

.disabled-menu-item {
  gap: 8px;
  font-size: 12px;
  padding: 4px 6px;
  border-radius: 7px;
}

.disabled-menu-item:hover {
  background: color-mix(in srgb, currentColor 5%, transparent);
}
</style>
