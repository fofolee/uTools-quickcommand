<template>
  <div class="code-editor" :style="{ height: height + 'px' }">
    <div class="editor-column">
      <slot name="toolbar" />
      <div class="editor-container">
        <div ref="editorContainer" class="monaco-container" />
        <div class="placeholder-wrapper" v-show="showPlaceholder">
          <div class="placeholder">
            {{ placeholder }}
          </div>
        </div>
      </div>
    </div>

    <!-- AI助手侧边栏 -->
    <Teleport
      v-if="hasAIAssistant && (showAIAssistant || assistantMounted)"
      :to="composerAssistant?.target.value || 'body'"
      :disabled="!composerAssistant"
    >
      <AssistantPane
        :storage-key="composerAssistant ? 'qc.composer.agentWidth' : undefined"
        v-show="showAIAssistant"
        :default-width="aiAssistantWidth"
      >
        <AIAssistantSideBar
          :language="language"
          :editor-adapter="editorAdapter"
          :command-context="commandContext"
          :command-adapter="commandAdapter"
          :session-key="sessionKey || composerAssistant?.sessionKey"
          @close="toggleAIAssistant(false)"
        />
      </AssistantPane>
    </Teleport>

    <!-- AI助手按钮 -->
    <Teleport
      v-if="composerAssistant?.tools.value && hasAIAssistant && assistantOpen === undefined"
      :to="composerAssistant.tools.value"
    >
      <button
        type="button"
        class="assistant-toggle line"
        :aria-expanded="showAIAssistant"
        :aria-label="showAIAssistant ? '收起 AI 助手' : '打开 AI 助手'"
        @click="toggleAIAssistant(!showAIAssistant)"
      >
        <q-icon name="auto_awesome" /> AI 助手
      </button>
    </Teleport>
    <div
      v-else-if="!composerAssistant && hasAIAssistant && assistantOpen === undefined"
      class="ai-button-wrapper"
    >
      <q-btn
        round
        dense
        color="primary"
        icon="auto_awesome"
        aria-label="打开 AI 助手"
        @click="toggleAIAssistant(true)"
        v-if="!showAIAssistant"
      >
      </q-btn>
    </div>
  </div>
</template>

<script>
import { enableVariableEditing } from "./variableEditing";
import * as monaco from "monaco-editor";
import importAll from "js/common/importAll.js";
import { defineComponent } from "vue";
import AssistantPane from "components/ai/AssistantPane.vue";
import AIAssistantSideBar from "components/ai/AIAssistantSideBar.vue";
import editorOptions from "js/options/editorOptions.js";
const { findUniqueText } = require("js/ai/editorAgentUtils.js");

// 批量导入关键字补全
let languageCompletions = importAll(
  require.context("plugins/monaco/completions/", false, /\.js$/)
);

let monacoCompletionProviders = {};

// 声明文件映射
const typeDefinitions = {
  javascript: ["lib.es5.d.ts", "common.d.ts", "node.api.d.ts", "electron.d.ts"],
  quickcommand: [
    "lib.es5.d.ts",
    "common.d.ts",
    "node.api.d.ts",
    "electron.d.ts",
    "quickcommand.api.d.ts",
    "utools.api.d.ts",
    "shortcode.api.d.ts",
    "quickcomposer.d.ts",
  ],
};

export default defineComponent({
  name: "CodeEditor",
  components: {
    AssistantPane,
    AIAssistantSideBar,
  },
  inject: { composerAssistant: { default: null } },
  props: {
    // v-model 绑定值
    modelValue: {
      type: String,
      default: "",
    },
    // 编程语言
    language: {
      type: String,
      default: "javascript",
    },
    // 编辑器高度
    height: {
      type: Number,
      default: 300,
    },
    // 编辑器主题
    theme: {
      type: String,
      default: "vs",
    },
    // 编辑器选项
    options: {
      type: Object,
      default: () => ({}),
    },
    // placeholder提示文本
    placeholder: {
      type: String,
      default: "请输入...",
    },
    // 光标位置
    cursorPosition: {
      type: Object,
      default: () => ({}),
    },
    variableContext: Object,
    assistantOpen: { type: Boolean, default: undefined },
    hasAIAssistant: {
      type: Boolean,
      default: true,
    },
    aiAssistantWidth: {
      type: Number,
      default: 320,
    },
    commandContext: {
      type: Object,
      default: () => ({}),
    },
    commandAdapter: {
      type: Object,
      default: null,
    },
    sessionKey: {
      type: String,
      default: "",
    },
  },
  emits: [
    "update:modelValue",
    "update:cursorPosition",
    "saveHistory",
    "update:assistantOpen",
  ],
  data() {
    return {
      resizeTimeout: null,
      localAssistantOpen: false,
      assistantMounted: false,
      wordWrap: this.options.wordWrap || (this.composerAssistant ? "on" : "off"),
      assistantWrap: "on",
      agentTaskSnapshot: null,
      agentEditSnapshots: [],
    };
  },
  watch: {
    variableContext() {
      this.variables?.refresh();
    },
    activeWrap(wordWrap) {
      this.codeEditor?.updateOptions({ wordWrap });
    },
    showAIAssistant: {
      immediate: true,
      handler(visible) {
        if (visible) this.assistantMounted = true;
        else this.assistantWrap = "on";
      },
    },
    // 监听 v-model 值变化
    modelValue: {
      immediate: true,
      handler(newValue) {
        if (!this.codeEditor || this.codeEditor.getValue() === newValue) return;
        this.codeEditor.setValue(newValue || "");
      },
    },
    cursorPosition: {
      immediate: true,
      handler(newValue) {
        if (!this.codeEditor) return;
        const { lineNumber, column } = newValue;
        if (!lineNumber || !column) return;
        const pos = this.codeEditor.getPosition();
        if (pos.lineNumber === lineNumber && pos.column === column) return;
        this.codeEditor.setPosition(newValue);
      },
    },
    "$q.dark.isActive": {
      immediate: true,
      handler(newValue) {
        monaco.editor.setTheme(newValue ? "vs-dark" : "vs");
      },
    },
    language: {
      immediate: true,
      handler(newValue) {
        if (!this.codeEditor) return;
        const language = this.getHighlighter(newValue);
        monaco.editor.setModelLanguage(this.codeEditor.getModel(), language);
        this.loadTypes();
      },
    },
  },
  mounted() {
    this.initEditor();
    // 手动监听窗口大小变化，解决Monaco自动调整大小时导致ResizeObserver loop limit exceeded错误
    window.addEventListener("resize", this.resizeEditor);
    monaco.editor.setTheme(this.$q.dark.isActive ? "vs-dark" : "vs");
  },
  beforeUnmount() {
    this.destroyEditor();
  },
  methods: {
    // 初始化编辑器
    initEditor() {
      const language = this.getHighlighter(this.language);

      const options = {
        ...editorOptions,
        ...this.options,
        value: this.modelValue || "",
        language,
        theme: this.theme,
        wordWrap: this.activeWrap,
      };

      this.codeEditor = monaco.editor.create(
        this.$refs.editorContainer,
        options
      );
      if (this.variableContext) {
        this.variables = enableVariableEditing(this.codeEditor, () => this.variableContext);
      }
      this.listenEditorValue();
      this.loadTypes();
      this.registerLanguage();
      this.bindKeys();
      this.setCursorPosition(this.cursorPosition);
      // 初始化完成后立即触发一次布局更新
      this.$nextTick(() => {
        this.resizeEditor();
      });
    },
    // 监听编辑器值变化
    listenEditorValue() {
      this.codeEditor.focus();
      this.codeEditor.onDidChangeModelContent(() => {
        this.$emit("update:modelValue", this.codeEditor.getValue());
      });

      // 监听光标位置变化
      this.codeEditor.onDidChangeCursorPosition((e) => {
        this.$emit("update:cursorPosition", e.position);
      });
    },
    // 处理窗口大小变化
    resizeEditor() {
      if (this.resizeTimeout) {
        clearTimeout(this.resizeTimeout);
      }
      this.resizeTimeout = setTimeout(() => {
        this.codeEditor.layout();
      }, 50);
    },
    // 销毁编辑器
    destroyEditor() {
      clearTimeout(this.resizeTimeout);
      window.removeEventListener("resize", this.resizeEditor);
      if (!this.codeEditor) return;
      this.variables?.dispose();
      this.codeEditor.dispose();
      this.codeEditor = null;
    },
    // 聚焦编辑器
    focus() {
      this.codeEditor && this.codeEditor.focus();
    },
    registerLanguage() {
      const identifierPattern = "([a-zA-Z_]\\w*)";
      let getTokens = (code) => {
        const identifier = new RegExp(identifierPattern, "g");
        let tokens = [];
        let array1;
        while ((array1 = identifier.exec(code)) !== null) {
          tokens.push(array1[0]);
        }
        return Array.from(new Set(tokens));
      };
      let createDependencyProposals = (range, completions, curWord) => {
        let keys = [];
        // fix getValue of undefined
        const tokens = getTokens(this.codeEditor?.getModel()?.getValue());
        // 自定义变量、字符串
        for (const item of tokens) {
          if (item != curWord.word) {
            keys.push({
              label: item,
              kind: monaco.languages.CompletionItemKind.Text,
              documentation: "",
              insertText: item,
              range: range,
            });
          }
        }
        // 关键字、函数
        Object.keys(completions).forEach((ItemKind) => {
          if (!Array.isArray(completions[ItemKind])) return;
          completions[ItemKind].forEach((item) => {
            keys.push({
              label: item,
              kind: monaco.languages.CompletionItemKind[ItemKind],
              documentation: "",
              insertText: item,
              range: range,
            });
          });
        });
        return keys;
      };
      // 注册 applescript
      monaco.languages.register({
        id: "applescript",
      });
      // 注册自动补全
      Object.keys(languageCompletions).forEach((language) => {
        // 防止自动补全被多次注册
        if (monacoCompletionProviders[language]) return;
        const completions = languageCompletions[language].default;
        monaco.languages.registerCompletionItemProvider(language, {
          provideCompletionItems: function (model, position) {
            var word = model.getWordUntilPosition(position);
            var range = {
              startLineNumber: position.lineNumber,
              endLineNumber: position.lineNumber,
              startColumn: word.startColumn,
              endColumn: word.endColumn,
            };
            return {
              suggestions: createDependencyProposals(range, completions, word),
            };
          },
        });
        if (language === "applescript") {
          const { Keyword, Tokenizer, Operator, Symbol } = completions;
          // applescript 需要再添加语法高亮定义
          monaco.languages.setMonarchTokensProvider("applescript", {
            defaultToken: "",
            tokenPostfix: ".applescript",
            keywords: Keyword,
            operators: Operator,
            symbols: Symbol,
            tokenizer: Tokenizer,
          });
        }
        monacoCompletionProviders[language] = true;
      });
    },
    loadTypes() {
      monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions({
        noSemanticValidation: true,
        noSyntaxValidation: false,
      });

      const options = {
        target: monaco.languages.typescript.ScriptTarget.ES6,
        allowNonTsExtensions: true,
        allowJs: true,
      };

      // webjavascript 使用默认配置
      if (this.language === "webjavascript") {
        monaco.languages.typescript.javascriptDefaults.setCompilerOptions(
          options
        );
        return;
      }

      // 其他语言根据语言加载对应的声明文件
      monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
        ...options,
        lib: [],
      });

      const files = typeDefinitions[this.language] || [];
      const declarations = files.map((file) => {
        try {
          return require(`!raw-loader!plugins/monaco/types/${file}`).default;
        } catch (e) {
          console.warn(`Failed to load type definition: ${file}`, e);
          return "";
        }
      });

      if (declarations.length > 0) {
        // 添加声明文件
        monaco.languages.typescript.javascriptDefaults.addExtraLib(
          declarations.join("\n"),
          "api.d.ts"
        );
      }
    },
    getHighlighter(language) {
      const highLightLanguageDict = {
        quickcommand: "javascript",
        webjavascript: "javascript",
        cmd: "bat",
      };
      return highLightLanguageDict[language] || language;
    },
    setCursorPosition(position) {
      if (!position.lineNumber || !position.column) return;
      this.codeEditor.setPosition(position);
    },
    bindKeys() {
      // alt + z 换行
      this.codeEditor.addCommand(
        monaco.KeyMod.Alt | monaco.KeyCode.KeyZ,
        () => {
          const key = this.showAIAssistant ? "assistantWrap" : "wordWrap";
          this[key] = this.activeWrap === "on" ? "off" : "on";
        }
      );
    },
    insertVariable(label) {
      this.variables?.insert(label);
    },
    // 替换选中的文本，供外部调用
    replaceEditorSelection(text) {
      var selection = this.codeEditor.getSelection();
      var range = new monaco.Range(
        selection.startLineNumber,
        selection.startColumn,
        selection.endLineNumber,
        selection.endColumn
      );
      var id = { major: 1, minor: 1 };
      var op = {
        identifier: id,
        range: range,
        text: text,
        forceMoveMarkers: true,
      };
      this.codeEditor.executeEdits("my-source", [op]);
    },
    readEditorContext() {
      if (!this.codeEditor) return {};
      const model = this.codeEditor.getModel();
      const selection = this.codeEditor.getSelection();
      return {
        language: this.language,
        code: model.getValue(),
        versionId: model.getVersionId(),
        cursor: this.codeEditor.getPosition(),
        selection: {
          startLineNumber: selection.startLineNumber,
          startColumn: selection.startColumn,
          endLineNumber: selection.endLineNumber,
          endColumn: selection.endColumn,
        },
        selectedText: model.getValueInRange(selection),
      };
    },
    beginAgentTask() {
      const context = this.readEditorContext();
      this.agentTaskSnapshot = {
        code: context.code || "",
        selection: context.selection,
      };
      this.agentEditSnapshots = [];
      this.$emit("saveHistory", {
        content: context.code || "",
        source: "ai-start",
        label: "AI 修改前",
      });
      return context;
    },
    applyAgentEdit(range, text, description) {
      const model = this.codeEditor.getModel();
      if (this.variables && !this.variables.accepts(range, text)) {
        throw new Error("特殊变量只能整体替换或修改参数");
      }
      const before = this.readEditorContext();
      this.agentEditSnapshots.push({
        code: before.code,
        selection: before.selection,
      });
      this.codeEditor.pushUndoStop();
      this.codeEditor.executeEdits("quickcommand-ai-agent", [
        {
          range,
          text,
          forceMoveMarkers: true,
        },
      ]);
      this.codeEditor.pushUndoStop();
      this.$emit("saveHistory", {
        content: model.getValue(),
        source: "ai-edit",
        label: description,
      });
      const start = range.getStartPosition();
      const end = model.getPositionAt(
        model.getOffsetAt(start) + String(text).length
      );
      this.codeEditor.setSelection(
        new monaco.Selection(
          start.lineNumber,
          start.column,
          end.lineNumber,
          end.column
        )
      );
      return {
        success: true,
        description,
        range: {
          startLineNumber: start.lineNumber,
          startColumn: start.column,
          endLineNumber: end.lineNumber,
          endColumn: end.column,
        },
        versionId: model.getVersionId(),
      };
    },
    replaceAgentExact(oldText, newText) {
      if (typeof oldText !== "string" || !oldText) {
        throw new Error("old_text 不能为空");
      }
      if (typeof newText !== "string") {
        throw new Error("new_text 必须是字符串");
      }
      if (oldText === newText) {
        throw new Error("新旧文本相同，无需修改");
      }
      const model = this.codeEditor.getModel();
      const code = model.getValue();
      const firstIndex = findUniqueText(code, oldText);
      const start = model.getPositionAt(firstIndex);
      const end = model.getPositionAt(firstIndex + oldText.length);
      return this.applyAgentEdit(
        new monaco.Range(
          start.lineNumber,
          start.column,
          end.lineNumber,
          end.column
        ),
        newText,
        `局部替换第 ${start.lineNumber}-${end.lineNumber} 行`
      );
    },
    replaceAgentSelection(selectedText, newText) {
      const model = this.codeEditor.getModel();
      const selection = this.codeEditor.getSelection();
      const currentText = model.getValueInRange(selection);
      if (!currentText) {
        throw new Error("当前没有选中代码");
      }
      if (currentText !== selectedText) {
        throw new Error("选区已变化，请重新读取编辑器上下文");
      }
      return this.applyAgentEdit(selection, newText, "替换当前选区");
    },
    writeAgentCode(code) {
      const model = this.codeEditor.getModel();
      if (model.getValue().trim()) {
        throw new Error("编辑器已有代码，请使用 replace_code 局部修改");
      }
      if (typeof code !== "string" || !code.trim()) {
        throw new Error("生成的代码不能为空");
      }
      return this.applyAgentEdit(
        model.getFullModelRange(),
        code,
        "生成完整脚本"
      );
    },
    restoreAgentSnapshot(snapshot, description) {
      if (!snapshot || !this.codeEditor) {
        return { success: false, error: "没有可恢复的 AI 修改" };
      }
      const model = this.codeEditor.getModel();
      this.$emit("saveHistory", {
        content: model.getValue(),
        source: "ai-undo-base",
        label: "AI 撤销前",
      });
      this.codeEditor.pushUndoStop();
      this.codeEditor.executeEdits("quickcommand-ai-rollback", [
        {
          range: model.getFullModelRange(),
          text: snapshot.code,
          forceMoveMarkers: true,
        },
      ]);
      this.codeEditor.pushUndoStop();
      if (snapshot.selection) {
        this.codeEditor.setSelection(snapshot.selection);
      }
      this.$emit("saveHistory", {
        content: snapshot.code,
        source: "ai-undo",
        label: description,
      });
      return { success: true, description };
    },
    undoLastAgentEdit() {
      return this.restoreAgentSnapshot(
        this.agentEditSnapshots.pop(),
        "已撤销上一步 AI 修改"
      );
    },
    rollbackAgentTask() {
      const result = this.restoreAgentSnapshot(
        this.agentTaskSnapshot,
        "已回滚本次 AI 任务"
      );
      if (result.success) {
        this.agentTaskSnapshot = null;
        this.agentEditSnapshots = [];
      }
      return result;
    },
    getEditorDiagnostics() {
      if (!this.codeEditor) return [];
      const model = this.codeEditor.getModel();
      return monaco.editor
        .getModelMarkers({ resource: model.uri })
        .map((marker) => ({
          severity: marker.severity,
          message: marker.message,
          startLineNumber: marker.startLineNumber,
          startColumn: marker.startColumn,
          endLineNumber: marker.endLineNumber,
          endColumn: marker.endColumn,
        }));
    },
    // 格式化文档，供外部调用
    formatDocument() {
      this.codeEditor.getAction("editor.action.formatDocument").run();
    },
    updateEditorValue(type, value) {
      if (type === "replace") {
        this.applyAgentEdit(
          this.codeEditor.getModel().getFullModelRange(),
          value,
          "替换当前代码"
        );
      } else if (type === "insert") {
        this.replaceEditorSelection(value);
        this.$emit("saveHistory", {
          content: this.codeEditor.getValue(),
          source: "manual",
          label: "插入代码",
        });
      }
    },
    toggleAIAssistant(value) {
      this.localAssistantOpen = value;
      this.$emit("update:assistantOpen", value);
    },
  },
  computed: {
    showAIAssistant() {
      return this.hasAIAssistant && (this.assistantOpen ?? this.localAssistantOpen);
    },
    activeWrap() {
      return this.showAIAssistant ? this.assistantWrap : this.wordWrap;
    },
    editorAdapter() {
      return {
        read: () => this.readEditorContext(),
        beginTask: () => this.beginAgentTask(),
        replaceExact: (oldText, newText) =>
          this.replaceAgentExact(oldText, newText),
        replaceSelection: (selectedText, newText) =>
          this.replaceAgentSelection(selectedText, newText),
        writeCode: (code) => this.writeAgentCode(code),
        getDiagnostics: () => this.getEditorDiagnostics(),
        undoLastEdit: () => this.undoLastAgentEdit(),
        rollbackTask: () => this.rollbackAgentTask(),
      };
    },
    showPlaceholder() {
      return this.placeholder && !this.modelValue;
    },
  },
});
</script>

<style scoped>
.code-editor {
  width: 100%;
  container-type: inline-size;
  overflow: hidden;
  position: relative;
  border-radius: 4px;
  display: flex;
}

.editor-column {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.editor-container {
  position: relative;
  flex: 1;
  min-height: 0;
}

.monaco-container {
  width: 100%;
  height: 100%;
}

.assistant-toggle {
  background: var(--wash);
  color: var(--blue);
  font-size: 12px;
  padding: 5px 9px;
  gap: 5px;
}
.assistant-toggle[aria-expanded="true"] {
  background: var(--accent);
  color: white;
}
.ai-button-wrapper {
  position: absolute;
  right: 30px;
  bottom: 30px;
  z-index: 500;
}

.placeholder-wrapper {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  padding-left: 40px;
  pointer-events: none;
}

.placeholder {
  font-size: 14px;
  font-family: sans-serif;
  user-select: none;
  opacity: 0.4;
}
</style>

<style>
.monaco-editor .qc-variable {
  background: color-mix(in srgb, var(--q-primary) 28%, transparent);
  color: color-mix(in srgb, var(--q-primary) 48%, var(--utools-font-color)) !important;
}
.monaco-editor .qc-suffix {
  border-radius: 0 4px 4px 0;
}
.monaco-editor .qc-prefix {
  border-radius: 4px 0 0 4px;
}
.monaco-editor .qc-brace {
  /* 保留标签两端的圆角留白，Monaco 通过实际字宽计算光标位置。 */
  letter-spacing: -0.46em !important;
  -webkit-text-fill-color: transparent;
  color: transparent !important;
}
.monaco-editor .qc-field {
  background: color-mix(in srgb, var(--q-primary) 15%, transparent);
  box-shadow: inset 0 -1px var(--q-primary);
  color: var(--utools-font-color) !important;
}
</style>
