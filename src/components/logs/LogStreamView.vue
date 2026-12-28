<template>
  <div class="log-stream">
    <div class="stream-toolbar row items-center no-wrap">
      <q-input
        v-model="keyword"
        dense
        borderless
        clearable
        placeholder="筛选当前日志..."
        class="col stream-search"
      >
        <template #prepend>
          <q-icon name="filter_list" size="14px" />
        </template>
      </q-input>
      <div class="level-seg row items-center no-wrap">
        <button
          type="button"
          class="seg-btn"
          :class="{ active: levelFilter === 'all' }"
          @click="levelFilter = 'all'"
        >
          全部
        </button>
        <button
          type="button"
          class="seg-btn"
          :class="{ active: levelFilter === 'error' }"
          @click="levelFilter = 'error'"
        >
          仅错误
        </button>
      </div>
      <q-btn
        flat
        dense
        no-caps
        icon="content_copy"
        label="复制"
        size="sm"
        class="copy-btn"
        @click="copyLogs"
      />
    </div>

    <div v-if="detail.truncated" class="truncated-tip row items-center no-wrap">
      <q-icon name="info" size="13px" class="q-mr-xs" />
      日志已达单条记录上限，后续内容已截断保存。
    </div>

    <div v-if="detail.errorStack" class="stack-box">
      <div class="stack-title row items-center no-wrap">
        <q-icon name="bug_report" size="13px" class="q-mr-xs" />
        错误堆栈
      </div>
      <pre class="stack-pre scroll">{{ detail.errorStack }}</pre>
    </div>

    <div class="stream-shell column">
      <div class="stream-body scroll">
        <div v-if="!filteredLogs.length" class="stream-empty">
          {{ detail.logs?.length ? "没有匹配的日志行" : "本次运行未产生日志输出" }}
        </div>
        <div
          v-for="(entry, idx) in filteredLogs"
          :key="`${entry.ts}-${idx}`"
          class="log-row"
          :class="`level-${entry.level}`"
        >
          <span class="log-time" :title="formatFullTime(entry.ts)">
            {{ formatTime(entry.ts) }}
          </span>
          <span
            class="log-tag"
            :title="`${entry.level} / ${entry.stream}`"
          >
            {{ shortTag(entry) }}
          </span>
          <pre class="log-text">{{ entry.text }}</pre>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
const SHORT_TAGS = {
  log: "OUT",
  info: "INFO",
  warn: "WARN",
  error: "ERR",
  debug: "DBG",
  system: "SYS",
};

export default {
  name: "LogStreamView",
  props: {
    detail: {
      type: Object,
      required: true,
    },
  },
  data() {
    return {
      keyword: "",
      levelFilter: "all",
    };
  },
  computed: {
    filteredLogs() {
      const list = Array.isArray(this.detail?.logs) ? this.detail.logs : [];
      const kw = String(this.keyword || "").trim().toLowerCase();
      return list.filter((entry) => {
        if (this.levelFilter === "error" && entry.level !== "error") return false;
        if (kw && !String(entry.text || "").toLowerCase().includes(kw)) return false;
        return true;
      });
    },
  },
  watch: {
    "detail.runId"() {
      this.keyword = "";
      this.levelFilter = "all";
    },
  },
  methods: {
    shortTag(entry) {
      if (entry.stream === "stderr" && entry.level === "error") return "ERR";
      return SHORT_TAGS[entry.level] || String(entry.level || "OUT").toUpperCase().slice(0, 4);
    },
    formatTime(ts) {
      if (!ts) return "--:--:--";
      const d = new Date(ts);
      return [d.getHours(), d.getMinutes(), d.getSeconds()]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
    },
    formatFullTime(ts) {
      if (!ts) return "";
      const d = new Date(ts);
      return `${this.formatTime(ts)}.${String(d.getMilliseconds()).padStart(3, "0")}`;
    },
    copyLogs() {
      const lines = this.filteredLogs.map(
        (e) => `${this.formatFullTime(e.ts)} [${e.level}/${e.stream}] ${e.text}`
      );
      if (this.detail.errorStack) {
        lines.unshift(`--- 错误堆栈 ---\n${this.detail.errorStack}\n----------------`);
      }
      const text = lines.join("\n") || this.detail.error || "";
      if (!text) return;
      window.utools.copyText(text);
      quickcommand.showMessageBox("已复制日志内容");
    },
  },
};
</script>

<style scoped>
.log-stream {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.stream-toolbar {
  height: 34px;
  padding: 0 10px;
  gap: 6px;
}

.stream-search {
  background: var(--wash, color-mix(in srgb, currentColor 5%, transparent));
  border-radius: 7px;
  padding: 0 8px;
  height: 24px;
  font-size: 11.5px;
}

.stream-search :deep(.q-field__control),
.stream-search :deep(.q-field__marginal) {
  height: 24px;
  min-height: 24px;
}

.level-seg {
  padding: 2px;
  border-radius: 7px;
  background: var(--wash, color-mix(in srgb, currentColor 5%, transparent));
  gap: 2px;
}

.seg-btn {
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 11px;
  line-height: 1;
  padding: 4px 8px;
  border-radius: 5px;
  cursor: pointer;
  opacity: 0.72;
  white-space: nowrap;
}

.seg-btn:hover {
  opacity: 1;
}

.seg-btn.active {
  background: var(--q-primary);
  color: #fff;
  opacity: 1;
  font-weight: 500;
}

.copy-btn {
  height: 24px;
  border-radius: 7px;
  padding: 0 7px;
  font-size: 11px;
}

.truncated-tip {
  font-size: 11px;
  margin: 0 10px 6px;
  padding: 4px 9px;
  border-radius: 7px;
  color: #d97706;
  background: rgba(217, 119, 6, 0.1);
}

.stack-box {
  margin: 2px 10px 6px;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(229, 57, 53, 0.08);
  border: 1px solid rgba(229, 57, 53, 0.2);
}

.stack-title {
  font-size: 10.5px;
  font-weight: 600;
  color: #e53935;
  margin-bottom: 3px;
}

:global(.body--dark) .stack-title {
  color: #f87171;
}

.stack-pre {
  margin: 0;
  font-family: Consolas, Monaco, "Courier New", monospace;
  font-size: 11px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 92px;
  overflow: auto;
  user-select: text;
}

.stream-shell {
  flex: 1;
  min-height: 0;
  margin: 2px 10px 10px;
  border-radius: 10px;
  background: color-mix(in srgb, currentColor 3%, transparent);
  border: 1px solid var(--line, color-mix(in srgb, currentColor 9%, transparent));
  overflow: hidden;
}

.stream-body {
  flex: 1;
  min-height: 0;
  padding: 6px 8px;
  font-family: Consolas, Monaco, "Courier New", monospace;
  font-size: 11.5px;
}

.stream-empty {
  text-align: center;
  padding: 36px 0;
  opacity: 0.48;
  font-family: inherit;
  font-size: 12px;
}

.log-row {
  display: grid;
  grid-template-columns: 58px 40px 1fr;
  gap: 6px;
  align-items: start;
  padding: 2px 5px;
  border-radius: 5px;
  line-height: 1.45;
}

.log-row:hover {
  background: color-mix(in srgb, currentColor 4.5%, transparent);
}

.log-time {
  font-size: 10.5px;
  opacity: 0.5;
  font-variant-numeric: tabular-nums;
}

.log-tag {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.2px;
  opacity: 0.65;
  padding-top: 1px;
}

.log-text {
  margin: 0;
  font-family: inherit;
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
}

.level-error {
  color: #e53935;
  background: rgba(229, 57, 53, 0.06);
}

:global(.body--dark) .level-error {
  color: #f87171;
  background: rgba(248, 113, 113, 0.1);
}

.level-warn {
  color: #d97706;
}

:global(.body--dark) .level-warn {
  color: #fbbf24;
}

.level-info {
  color: var(--q-primary);
}

.level-system {
  opacity: 0.68;
  font-style: italic;
}

.level-debug {
  opacity: 0.58;
}
</style>
