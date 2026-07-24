<template>
  <div class="code-diff-viewer">
    <div class="diff-toolbar">
      <span class="diff-stat added">+{{ stats.added }}</span>
      <span class="diff-stat removed">-{{ stats.removed }}</span>
      <q-space />
      <q-btn
        v-if="isLong"
        flat
        dense
        no-caps
        size="xs"
        :icon-right="expanded ? 'expand_less' : 'expand_more'"
        :label="expanded ? '收起 Diff' : '展开完整 Diff'"
        @click="expanded = !expanded"
      />
    </div>
    <div v-if="visibleLines.length" class="diff-code">
      <div
        v-for="(line, index) in visibleLines"
        :key="`${line.type}-${index}`"
        :class="['diff-line', `diff-${line.type}`]"
      >
        <span class="diff-prefix">{{ line.prefix }}</span>
        <span class="diff-text">{{ line.text || " " }}</span>
      </div>
      <div v-if="isLong && !expanded" class="diff-omitted">
        省略 {{ lines.length - visibleLines.length }} 行
      </div>
    </div>
    <div v-else class="diff-empty">此版本没有代码变化</div>
  </div>
</template>

<script>
const {
  getDiffParts,
  getDiffStats,
} = require("js/editorVersionUtils.js");

export default {
  name: "CodeDiffViewer",
  props: {
    oldText: {
      type: String,
      default: "",
    },
    newText: {
      type: String,
      default: "",
    },
    maxLines: {
      type: Number,
      default: 80,
    },
  },
  data() {
    return {
      expanded: false,
    };
  },
  computed: {
    stats() {
      return getDiffStats(this.oldText, this.newText);
    },
    lines() {
      return getDiffParts(this.oldText, this.newText).flatMap((part) => {
        const value = part.value.endsWith("\n")
          ? part.value.slice(0, -1)
          : part.value;
        if (!value && !part.added && !part.removed) return [];
        const type = part.added
          ? "added"
          : part.removed
          ? "removed"
          : "context";
        const prefix = part.added ? "+" : part.removed ? "-" : " ";
        return value.split("\n").map((text) => ({ type, prefix, text }));
      });
    },
    isLong() {
      return this.lines.length > this.maxLines;
    },
    visibleLines() {
      if (!this.isLong || this.expanded) return this.lines;
      return this.lines.slice(0, this.maxLines);
    },
  },
  watch: {
    oldText() {
      this.expanded = false;
    },
    newText() {
      this.expanded = false;
    },
  },
};
</script>

<style scoped>
.code-diff-viewer {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border-color);
  border-radius: 5px;
  background: rgba(127, 127, 127, 0.04);
}

.diff-toolbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  min-height: 28px;
  padding: 2px 7px;
  border-bottom: 1px solid var(--border-color);
}

.diff-stat {
  margin-right: 8px;
  font-family: monospace;
  font-size: 11px;
  font-weight: 600;
}

.diff-stat.added {
  color: #2e7d32;
}

.diff-stat.removed {
  color: #d32f2f;
}

.diff-code {
  flex: 1;
  min-height: 0;
  max-height: none;
  overflow: auto;
  font-family: monospace;
  font-size: 11px;
  line-height: 1.45;
}

.diff-line {
  display: flex;
  min-width: max-content;
  white-space: pre;
}

.diff-prefix {
  position: sticky;
  left: 0;
  width: 22px;
  flex: 0 0 22px;
  text-align: center;
  user-select: none;
}

.diff-text {
  padding-right: 10px;
}

.diff-context {
  color: var(--q-color-grey-7);
}

.diff-added {
  background: rgba(76, 175, 80, 0.12);
}

.diff-added .diff-prefix {
  color: #2e7d32;
  background: rgba(76, 175, 80, 0.16);
}

.diff-removed {
  background: rgba(244, 67, 54, 0.12);
}

.diff-removed .diff-prefix {
  color: #d32f2f;
  background: rgba(244, 67, 54, 0.16);
}

.diff-omitted,
.diff-empty {
  padding: 10px;
  color: #888;
  font-size: 11px;
  text-align: center;
}
</style>
