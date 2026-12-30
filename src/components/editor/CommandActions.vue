<template>
  <div class="command-actions">
    <q-btn
      label="版本"
      aria-label="版本"
      class="action-btn version-btn"
      dense
      flat
      stretch
      :icon="isSaving ? 'check_circle' : 'history'"
      :class="{ 'saving-animation': isSaving }"
      @click="$refs.history.open()"
    ></q-btn>
    <SpecialVariableMenu
      :context="variableContext"
      @insert="$emit('action', 'insert-variable', $event)"
    />
    <template v-if="showControls">
      <q-separator vertical class="q-my-xs" />
      <q-btn
        v-if="!isRunCodePage"
        class="action-btn run-btn"
        dense
        flat
        stretch
        color="primary"
        icon="arrow_back"
        label="退出"
        @click="$emit('action', 'back')"
      ></q-btn>
      <q-btn
        class="action-btn run-btn"
        dense
        flat
        color="primary"
        icon="play_arrow"
        aria-label="运行"
        :label="`运行(${ctrlKey}B)`"
        @click="$emit('action', 'run')"
      ></q-btn>
      <q-btn
        v-if="!isRunCodePage"
        :disable="!canCommandSave"
        :color="canCommandSave ? 'primary' : 'grey'"
        class="action-btn save-btn"
        flat
        dense
        icon="save"
        :label="`保存(${ctrlKey}S)`"
        @click="$emit('action', 'save')"
      ></q-btn>
    </template>

    <!-- 版本管理组件 -->
    <EditorHistory
      ref="history"
      :command-code="commandCode"
      :current-content="currentContent"
      :current-program="currentProgram"
      @restore="$emit('action', 'restore', $event)"
    />
  </div>
</template>

<script>
import SpecialVariableMenu from "./SpecialVariableMenu.vue";
import EditorHistory from "components/popup/EditorHistory.vue";

export default {
  name: "CommandActions",
  components: {
    SpecialVariableMenu,
    EditorHistory,
  },
  props: {
    variableContext: { type: Object, required: true },
    showControls: Boolean,
    canCommandSave: {
      type: Boolean,
      default: true,
    },
    commandCode: {
      type: String,
      default: "temp",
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
  emits: ["action"],
  data() {
    return {
      ctrlKey: window.utools.isMacOS() ? "⌘" : "⌃",
      isSaving: false,
    };
  },
  computed: {
    isRunCodePage() {
      return this.$route.name === "code";
    },
  },
  methods: {
    tryToSave(content, program, options = {}) {
      const saved = this.$refs.history.tryToSave(content, program, options);
      if (saved) this.showSaveAnimation();
    },
    showSaveAnimation() {
      this.isSaving = true;
      setTimeout(() => {
        this.isSaving = false;
      }, 2000);
    },
  },
};
</script>

<style scoped>
.command-actions {
  flex: none;
  display: flex;
  align-items: center;
}

/* 保存动画 */
@keyframes saving {
  0% {
    transform: scale(1);
    opacity: 1;
  }
  30% {
    transform: scale(1.4);
    opacity: 0.8;
  }
  60% {
    transform: scale(0.8);
    opacity: 0.6;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

.saving-animation :deep(.q-icon) {
  animation: saving 2s cubic-bezier(0.4, 0, 0.2, 1);
  will-change: transform, opacity;
}

/* 运行按钮动画 */
.run-btn:hover :deep(.q-icon) {
  display: inline-block;
  animation: leftRight 1.5s infinite;
}

/* 保存按钮动画 */
.save-btn:not([disabled]):hover :deep(.q-icon) {
  display: inline-block;
  animation: upDown 1.2s infinite;
}
</style>
