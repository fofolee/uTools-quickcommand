<template>
  <div class="editor-history-container">
    <q-dialog
      v-model="show"
      position="right"
      transition-show="slide-left"
      transition-hide="slide-right"
      seamless
    >
      <q-card class="version-card q-pa-none">
        <div class="version-layout">
          <div class="preview-container">
            <div class="preview-header">
              <div>
                <div class="text-h6">版本预览</div>
                <div v-if="selectedVersion" class="text-caption text-grey-7">
                  {{ shortId(selectedVersion.id) }} ·
                  {{ getSourceLabel(selectedVersion.source) }}
                </div>
              </div>
              <q-space />
              <div class="preview-mode-buttons">
                <q-btn
                  flat
                  round
                  dense
                  icon="difference"
                  :color="previewMode === 'parent' ? 'primary' : 'grey-7'"
                  @click="setPreviewMode('parent')"
                >
                  <q-tooltip>查看修改记录</q-tooltip>
                </q-btn>
                <q-btn
                  flat
                  round
                  dense
                  icon="code"
                  :color="previewMode === 'content' ? 'primary' : 'grey-7'"
                  @click="setPreviewMode('content')"
                >
                  <q-tooltip>查看完整代码</q-tooltip>
                </q-btn>
              </div>
            </div>

            <div v-if="previewError" class="preview-placeholder text-negative">
              <q-icon name="error_outline" size="38px" />
              <div class="q-mt-sm">{{ previewError }}</div>
            </div>
            <CodeDiffViewer
              v-else-if="selectedVersion && previewMode !== 'content'"
              class="version-diff"
              :old-text="previewOldText"
              :new-text="previewNewText"
              :max-lines="160"
            />
            <pre
              v-else-if="selectedVersion"
              class="content-preview"
            >{{ selectedContent }}</pre>
            <div v-else class="preview-placeholder">
              <q-icon name="account_tree" size="48px" color="grey-7" />
              <div class="text-grey-7 q-mt-sm">尚无代码版本</div>
            </div>

          </div>

          <div class="version-list-container">
            <q-card-section class="header-section row items-center">
              <div>
                <div class="text-h6">版本管理</div>
                <div class="text-caption text-grey-7">
                  {{ versions.length }}/100 个版本
                </div>
              </div>
              <q-icon name="help_outline" class="q-ml-sm">
                <q-tooltip max-width="320px">
                  版本保存在 uTools 数据库中，支持持久化与多端同步。<br />
                  系统使用周期快照和增量补丁节省空间，最多保留最近 100
                  个版本。<br />
                  保存、运行、AI 修改和版本恢复会自动生成版本。<br />
                  恢复不会删除后续历史，而是在当前版本之后追加一个新版本。
                </q-tooltip>
              </q-icon>
              <q-space />
              <q-btn
                flat
                round
                dense
                icon="delete_sweep"
                :disable="!versions.length"
                @click="confirmClear"
              >
                <q-tooltip>清空全部版本</q-tooltip>
              </q-btn>
              <q-btn icon="close" flat round dense v-close-popup />
            </q-card-section>

            <q-separator />
            <q-scroll-area class="version-list">
              <q-list separator>
                <q-item
                  v-for="(item, index) in versions"
                  :key="item.id"
                  clickable
                  v-ripple
                  :active="selectedVersionId === item.id"
                  active-class="selected-version"
                  @click="selectVersion(item)"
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
                    <div class="row items-center q-gutter-x-xs q-mt-xs">
                      <q-badge
                        :color="getSourceColor(item.source)"
                        :label="getSourceLabel(item.source)"
                      />
                      <span class="text-caption text-grey-7">
                        {{ formatDate(item.timestamp) }}
                      </span>
                    </div>
                    <div class="version-stats q-mt-xs">
                      <span class="added">+{{ item.stats?.added || 0 }}</span>
                      <span class="removed">-{{ item.stats?.removed || 0 }}</span>
                      <span class="text-grey-7">{{ item.program }}</span>
                    </div>
                  </q-item-section>
                  <q-item-section side>
                    <q-btn
                      flat
                      round
                      dense
                      icon="restore"
                      color="primary"
                      @click.stop="confirmRestore(item)"
                    >
                      <q-tooltip>恢复此版本</q-tooltip>
                    </q-btn>
                  </q-item-section>
                </q-item>
              </q-list>
            </q-scroll-area>
          </div>
        </div>
      </q-card>
    </q-dialog>
  </div>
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
  name: "EditorHistory",
  components: {
    CodeDiffViewer,
  },
  props: {
    commandCode: {
      type: String,
      required: true,
    },
    currentContent: {
      type: String,
      default: "",
    },
    currentProgram: {
      type: String,
      default: "quickcommand",
    },
  },
  emits: ["restore"],
  data() {
    return {
      show: false,
      versions: [],
      selectedVersionId: null,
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
  methods: {
    open() {
      editorVersionStore.migrateLegacyHistory(this.commandCode);
      this.loadVersions();
      this.show = true;
    },
    tryToSave(content, program, options = {}) {
      const result = editorVersionStore.appendVersion(this.commandCode, {
        content,
        program,
        source: options.source || "manual",
        label: options.label || "",
        metadata: options.metadata || {},
      });
      if (result.saved && this.show) this.loadVersions(result.version.id);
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
    selectVersion(item) {
      this.selectedVersionId = item.id;
      this.updatePreview();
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
        `确定恢复版本 ${this.shortId(
          version.id
        )} 吗？当前版本不会被删除。`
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
      return sourceOptions[source] || {
        label: source || "版本",
        color: "grey-7",
      };
    },
    getSourceLabel(source) {
      return this.getSourceOption(source).label;
    },
    getSourceColor(source) {
      return this.getSourceOption(source).color;
    },
    formatDate(timestamp) {
      const date = new Date(timestamp);
      const now = new Date();
      const diff = now - date;
      if (diff < 60 * 1000) return "刚刚";
      if (diff < 60 * 60 * 1000) {
        return `${Math.floor(diff / 60000)} 分钟前`;
      }
      if (diff < 24 * 60 * 60 * 1000) {
        return `${Math.floor(diff / 3600000)} 小时前`;
      }
      return `${date.getMonth() + 1}月${date.getDate()}日 ${String(
        date.getHours()
      ).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    },
  },
};
</script>

<style scoped>
.version-card {
  width: min(1080px, 100vw);
  max-width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: var(--utools-bg-color);
}

.version-layout {
  display: flex;
  height: 100%;
  overflow: hidden;
}

.preview-container {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 10px;
  gap: 8px;
  overflow: hidden;
}

.preview-header {
  display: flex;
  align-items: center;
  min-height: 42px;
}

.preview-mode-buttons {
  flex: 0 0 auto;
  display: flex;
  gap: 2px;
}

.version-diff,
.content-preview {
  flex: 1;
  min-height: 0;
  margin: 0;
  overflow: auto;
}

.content-preview {
  padding: 10px;
  border: 1px solid var(--border-color);
  border-radius: 5px;
  font-family: monospace;
  font-size: 12px;
  white-space: pre;
}

.preview-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.version-list-container {
  width: clamp(240px, 30vw, 320px);
  flex: 0 0 clamp(240px, 30vw, 320px);
  min-width: 0;
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--border-color);
}

.header-section {
  min-height: 60px;
  padding: 10px;
}

.version-list {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.selected-version {
  color: inherit;
  background: rgba(33, 150, 243, 0.1);
}

.version-graph {
  position: relative;
  min-width: 28px;
  padding-right: 8px;
  align-items: center;
}

.graph-dot {
  width: 10px;
  height: 10px;
  z-index: 1;
  border: 2px solid var(--q-primary);
  border-radius: 50%;
  background: var(--utools-bg-color);
}

.graph-line {
  position: absolute;
  top: 33px;
  bottom: -17px;
  left: 17px;
  width: 2px;
  background: var(--q-primary);
  opacity: 0.35;
}

.version-stats {
  display: flex;
  gap: 8px;
  font-family: monospace;
  font-size: 11px;
}

.version-stats .added {
  color: #2e7d32;
}

.version-stats .removed {
  color: #d32f2f;
}

@media (max-width: 680px) {
  .version-list-container {
    width: 230px;
    flex-basis: 230px;
  }

  .preview-container {
    padding: 8px;
  }

  .header-section {
    padding: 10px 8px;
  }
}
</style>
