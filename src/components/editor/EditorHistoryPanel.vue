<template>
  <section class="history-panel">
    <header class="history-header">
      <div class="history-heading">
        <q-icon name="history" size="18px" />
        <span>版本历史</span>
        <span class="history-count">{{ versions.length }}/100</span>
      </div>
      <q-space />
      <q-btn
        flat
        round
        dense
        size="sm"
        icon="delete_sweep"
        :disable="!versions.length"
        @click="confirmClear"
      >
        <q-tooltip>清空全部版本</q-tooltip>
      </q-btn>
      <q-btn
        v-if="closable"
        flat
        round
        dense
        size="sm"
        icon="close"
        @click="$emit('close')"
      />
    </header>

    <div class="history-view-switch">
      <q-btn
        flat
        dense
        no-caps
        icon="account_tree"
        label="版本"
        :class="{ active: panelView === 'list' }"
        @click="panelView = 'list'"
      />
      <q-btn
        flat
        dense
        no-caps
        icon="difference"
        label="预览"
        :disable="!selectedVersion"
        :class="{ active: panelView === 'preview' }"
        @click="panelView = 'preview'"
      />
    </div>

    <q-scroll-area v-if="panelView === 'list'" class="history-list">
      <q-list>
        <q-item
          v-for="(item, index) in versions"
          :key="item.id"
          clickable
          :active="selectedVersionId === item.id"
          active-class="selected-version"
          @click="selectVersion(item, true)"
        >
          <q-item-section avatar class="version-graph">
            <div class="graph-dot" />
            <div
              v-if="index < versions.length - 1"
              class="graph-line"
            />
          </q-item-section>
          <q-item-section>
            <div class="row items-center no-wrap">
              <q-item-label class="text-weight-medium ellipsis">
                {{ item.label || getSourceLabel(item.source) }}
              </q-item-label>
              <q-badge
                outline
                color="primary"
                class="q-ml-xs"
                :label="shortId(item.id)"
              />
            </div>
            <div class="version-meta">
              <q-badge
                :color="getSourceColor(item.source)"
                :label="getSourceLabel(item.source)"
              />
              <span>{{ formatDate(item.timestamp) }}</span>
              <span class="added">+{{ item.stats?.added || 0 }}</span>
              <span class="removed">-{{ item.stats?.removed || 0 }}</span>
            </div>
          </q-item-section>
          <q-item-section side>
            <q-btn
              flat
              round
              dense
              size="sm"
              icon="restore"
              color="primary"
              @click.stop="confirmRestore(item)"
            >
              <q-tooltip>恢复此版本</q-tooltip>
            </q-btn>
          </q-item-section>
        </q-item>
      </q-list>
      <div v-if="!versions.length" class="history-empty">
        <q-icon name="account_tree" size="38px" />
        <span>尚无代码版本</span>
      </div>
    </q-scroll-area>

    <div v-else class="history-preview">
      <div class="preview-toolbar">
        <div class="preview-title">
          <strong>{{ shortId(selectedVersion?.id) }}</strong>
          <span>{{ getSourceLabel(selectedVersion?.source) }}</span>
        </div>
        <q-space />
        <q-btn
          flat
          round
          dense
          size="sm"
          icon="difference"
          :color="previewMode === 'parent' ? 'primary' : 'grey-7'"
          @click="setPreviewMode('parent')"
        >
          <q-tooltip>查看修改</q-tooltip>
        </q-btn>
        <q-btn
          flat
          round
          dense
          size="sm"
          icon="code"
          :color="previewMode === 'content' ? 'primary' : 'grey-7'"
          @click="setPreviewMode('content')"
        >
          <q-tooltip>完整代码</q-tooltip>
        </q-btn>
        <q-btn
          flat
          round
          dense
          size="sm"
          icon="restore"
          color="primary"
          @click="confirmRestore()"
        >
          <q-tooltip>恢复此版本</q-tooltip>
        </q-btn>
      </div>
      <div v-if="previewError" class="preview-empty text-negative">
        {{ previewError }}
      </div>
      <CodeDiffViewer
        v-else-if="selectedVersion && previewMode !== 'content'"
        class="version-diff"
        :old-text="previewOldText"
        :new-text="previewNewText"
        :max-lines="160"
      />
      <pre v-else-if="selectedVersion" class="content-preview">{{
        selectedContent
      }}</pre>
      <div v-else class="preview-empty">请选择一个版本</div>
    </div>
  </section>
</template>

<script>
import CodeDiffViewer from "components/common/CodeDiffViewer.vue";
import { editorVersionStore } from "js/editorVersionStore.js";

const sourceOptions = {
  open: { label: "打开", color: "grey-7" },
  save: { label: "保存", color: "primary" },
  run: { label: "运行", color: "teal" },
  "ai-start": { label: "AI 基线", color: "deep-purple" },
  "ai-edit": { label: "AI 修改", color: "deep-purple" },
  "ai-undo": { label: "AI 撤销", color: "orange" },
  restore: { label: "恢复", color: "amber-9" },
  legacy: { label: "旧历史", color: "blue-grey" },
  manual: { label: "手动", color: "grey-8" },
};

export default {
  name: "EditorHistoryPanel",
  components: { CodeDiffViewer },
  props: {
    commandCode: { type: String, required: true },
    currentContent: { type: String, default: "" },
    currentProgram: { type: String, default: "quickcommand" },
    closable: { type: Boolean, default: true },
  },
  emits: ["restore", "close"],
  data() {
    return {
      versions: [],
      selectedVersionId: null,
      panelView: "list",
      previewMode: "parent",
      previewOldText: "",
      previewNewText: "",
      selectedContent: "",
      previewError: "",
    };
  },
  computed: {
    selectedVersion() {
      return this.versions.find(
        (version) => version.id === this.selectedVersionId
      );
    },
  },
  watch: {
    commandCode: {
      immediate: true,
      handler() {
        this.open();
      },
    },
  },
  methods: {
    open() {
      editorVersionStore.migrateLegacyHistory(this.commandCode);
      this.loadVersions();
    },
    tryToSave(content, program, options = {}) {
      const result = editorVersionStore.appendVersion(this.commandCode, {
        content,
        program,
        source: options.source || "manual",
        label: options.label || "",
        metadata: options.metadata || {},
      });
      if (result.saved) this.loadVersions(result.version.id);
      return result.saved;
    },
    loadVersions(selectedId) {
      this.versions = editorVersionStore.listVersions(this.commandCode);
      this.selectedVersionId =
        selectedId ||
        (this.versions.some((item) => item.id === this.selectedVersionId)
          ? this.selectedVersionId
          : this.versions[0]?.id || null);
      this.updatePreview();
    },
    selectVersion(item, showPreview = false) {
      this.selectedVersionId = item.id;
      this.updatePreview();
      if (showPreview) this.panelView = "preview";
    },
    setPreviewMode(mode) {
      this.previewMode = mode;
      this.updatePreview();
    },
    updatePreview() {
      this.previewError = "";
      if (!this.selectedVersion) {
        this.previewOldText = "";
        this.previewNewText = "";
        this.selectedContent = "";
        return;
      }
      try {
        this.selectedContent = editorVersionStore.getVersionContent(
          this.commandCode,
          this.selectedVersion.id
        );
        const comparison = editorVersionStore.compareVersion(
          this.commandCode,
          this.selectedVersion.id
        );
        this.previewOldText = comparison.oldContent;
        this.previewNewText = comparison.newContent;
      } catch (error) {
        this.previewError = error.message;
      }
    },
    async confirmRestore(version = this.selectedVersion) {
      if (!version) return;
      const confirmed = await window.quickcommand.showConfirmBox(
        `确定恢复版本 ${this.shortId(version.id)} 吗？当前版本不会被删除。`
      );
      if (!confirmed) return;
      try {
        editorVersionStore.appendVersion(this.commandCode, {
          content: this.currentContent,
          program: this.currentProgram,
          source: "manual",
          label: "恢复前状态",
        });
        const result = editorVersionStore.restoreVersion(
          this.commandCode,
          version.id
        );
        this.$emit("restore", {
          content: result.content,
          program: result.program,
          versionId: result.version.id,
        });
        this.loadVersions(result.version.id);
      } catch (error) {
        window.quickcommand.showMessageBox(error.message, "error");
      }
    },
    async confirmClear() {
      const confirmed = await window.quickcommand.showConfirmBox(
        "确定清空此命令的全部代码版本吗？此操作不可恢复。"
      );
      if (!confirmed) return;
      editorVersionStore.clearVersions(this.commandCode);
      this.loadVersions();
    },
    shortId(id) {
      return id?.slice(0, 10) || "";
    },
    getSourceOption(source) {
      return (
        sourceOptions[source] || {
          label: source || "版本",
          color: "grey-7",
        }
      );
    },
    getSourceLabel(source) {
      return this.getSourceOption(source).label;
    },
    getSourceColor(source) {
      return this.getSourceOption(source).color;
    },
    formatDate(timestamp) {
      const date = new Date(timestamp);
      const diff = Date.now() - date;
      if (diff < 60000) return "刚刚";
      if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
      if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
      return `${date.getMonth() + 1}月${date.getDate()}日 ${String(
        date.getHours()
      ).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    },
  },
};
</script>

<style scoped>
.history-panel {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--qc-editor-surface);
}

.history-header {
  height: var(--qc-editor-toolbar-height);
  flex: 0 0 var(--qc-editor-toolbar-height);
  display: flex;
  align-items: center;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid var(--qc-editor-border);
}

.history-heading,
.version-meta,
.preview-title {
  display: flex;
  align-items: center;
  gap: 7px;
}

.history-heading {
  font-size: 13px;
  font-weight: 600;
}

.history-count,
.version-meta,
.preview-title span {
  color: #858b96;
  font-size: 10px;
  font-weight: 400;
}

.history-view-switch {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--qc-editor-border);
}

.history-view-switch .q-btn {
  border-radius: 5px;
  color: #7d8490;
}

.history-view-switch .q-btn.active {
  color: var(--q-primary);
  background: var(--q-primary-opacity-10);
}

.history-list,
.history-preview,
.version-diff,
.content-preview {
  flex: 1;
  min-height: 0;
}

.history-list :deep(.q-item) {
  min-height: 64px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--qc-editor-border);
}

.selected-version {
  color: inherit;
  background: var(--q-primary-opacity-10);
}

.version-graph {
  position: relative;
  min-width: 24px;
  padding-right: 6px;
  align-items: center;
}

.graph-dot {
  width: 9px;
  height: 9px;
  z-index: 1;
  border: 2px solid var(--q-primary);
  border-radius: 50%;
  background: var(--qc-editor-surface);
}

.graph-line {
  position: absolute;
  top: 31px;
  bottom: -24px;
  left: 15px;
  width: 1px;
  background: var(--q-primary);
  opacity: 0.32;
}

.version-meta {
  margin-top: 5px;
}

.added {
  color: #2e7d32;
}

.removed {
  color: #d32f2f;
}

.history-empty,
.preview-empty {
  min-height: 220px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #858b96;
}

.history-preview {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.preview-toolbar {
  min-height: 42px;
  display: flex;
  align-items: center;
  padding: 0 6px 0 10px;
  border-bottom: 1px solid var(--qc-editor-border);
}

.preview-title {
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  font-size: 11px;
}

.version-diff {
  overflow: auto;
  border: 0;
  border-radius: 0;
}

.content-preview {
  margin: 0;
  padding: 10px;
  overflow: auto;
  background: var(--qc-editor-bg);
  font: 11px/1.55 "SFMono-Regular", Consolas, monospace;
  white-space: pre;
}
</style>
