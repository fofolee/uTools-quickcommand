<template>
  <header class="command-config row items-center no-wrap">
    <q-btn
      flat
      round
      dense
      icon="arrow_back"
      aria-label="返回"
      @click="$emit('action', 'back')"
    >
      <q-tooltip>返回命令列表 · {{ shortcut }}[</q-tooltip>
    </q-btn>
    <q-btn
      flat
      dense
      class="identity"
      aria-label="更换图标"
      @click="showIconPicker = true"
    >
      <q-avatar square size="28px"><img :src="features.icon" /></q-avatar>
      <q-tooltip>更换图标</q-tooltip>
    </q-btn>
    <input
      ref="name"
      class="command-name col"
      aria-label="命令名称"
      placeholder="输入命令名称"
      v-model="name"
    />
    <div class="settings row no-wrap">
      <q-btn
        v-for="item in sections"
        :key="item.id"
        flat
        no-caps
        dense
        :icon="item.icon"
        :aria-label="item.label"
        @click="section = item.id"
      >
        <span class="summary ellipsis">{{ item.summary }}</span>
        <q-tooltip>{{ item.label }} · {{ item.summary }}</q-tooltip>
      </q-btn>
    </div>
    <q-separator vertical inset />
    <q-btn
      flat
      dense
      :icon="running ? 'stop' : 'play_arrow'"
      :label="running ? '停止' : '运行'"
      :color="running ? 'negative' : undefined"
      class="run"
      @click="$emit('action', 'run')"
    >
      <q-tooltip>{{ running ? "停止" : "运行" }} · {{ shortcut }}B</q-tooltip>
    </q-btn>
    <q-btn
      unelevated
      color="primary"
      class="save"
      :disable="!canSave"
      label="保存"
      @click="$emit('action', 'save')"
    >
      <q-tooltip>保存 · {{ shortcut }}S</q-tooltip>
    </q-btn>
    <q-dialog v-model="showIconPicker">
      <IconPicker
        :name="features.explain"
        :icon="features.icon"
        @iconChanged="changeFeature('icon', $event)"
      />
    </q-dialog>
    <q-dialog :model-value="!!section" @update:model-value="section = ''">
      <CommandSettings
        v-if="section"
        :initial-section="section"
        :sections="sections"
        :model-value="modelValue"
        @update:model-value="$emit('update:modelValue', $event)"
      />
    </q-dialog>
  </header>
</template>

<script>
import IconPicker from "components/popup/IconPicker.vue";
import CommandSettings from "./CommandSettings.vue";
import { resolveTriggers, isWidgetCommand } from "js/commandRules";
import outputTypes from "js/options/outputTypes";
import commandTypes from "js/options/commandTypes";

export default {
  components: { IconPicker, CommandSettings },
  props: {
    modelValue: { type: Object, required: true },
    running: Boolean,
    canSave: { type: Boolean, default: true },
  },
  emits: ["update:modelValue", "action"],
  data: () => ({ section: "", showIconPicker: false }),
  computed: {
    features() {
      return this.modelValue.features;
    },
    name: {
      get() {
        return this.features.explain;
      },
      set(value) {
        this.changeFeature("explain", value);
      },
    },
    shortcut() {
      return window.utools.isMacOS() ? "⌘" : "Ctrl+";
    },
    sections() {
      const { mainPush } = this.features;
      const isWidget = isWidgetCommand(this.modelValue);
      const { cmds, triggerByName } = resolveTriggers(this.features, isWidget);
      const first = cmds[0];
      const trigger =
        typeof first === "string" ? first : commandTypes[first?.type]?.label;
      const output = outputTypes[this.modelValue.output];
      return [
        {
          id: "trigger",
          icon: isWidget
            ? "qc_widget"
            : triggerByName ? "qc_trigger" : commandTypes[first?.type || "key"]?.icon || "qc_trigger",
          label: "触发方式",
          summary: isWidget
            ? this.modelValue.widget.alwaysOnTop
              ? "桌面组件 · 置顶"
              : "桌面组件"
            : (triggerByName ? "按名称触发" : trigger) +
              (cmds.length > 1 ? " +" + (cmds.length - 1) : ""),
        },
        {
          id: "output",
          icon: output?.icon || "output",
          label: "运行结果",
          summary: mainPush
            ? "搜索面板推送"
            : output?.name === "html"
            ? "HTML 输出"
            : output?.label || "输出",
        },
        { id: "general", icon: "tune", label: "标签与平台", summary: "设置" },
      ];
    },
  },
  beforeUnmount() {
    document.removeEventListener("keydown", this.editorShortcut, true);
  },
  mounted() {
    document.addEventListener("keydown", this.editorShortcut, true);
    // 等 Monaco 和编排搜索框完成初始化后再定位新命令名称。
    if (!this.features.explain)
      requestAnimationFrame(() => this.$refs.name?.focus());
  },
  methods: {
    editorShortcut(e) {
      if (
        e.isComposing ||
        e.shiftKey ||
        e.altKey ||
        !(window.utools.isMacOS() ? e.metaKey : e.ctrlKey)
      )
        return;
      const action = { b: "run", s: "save", "[": "back" }[e.key.toLowerCase()];
      if (
        !action ||
        !this.$el.offsetWidth ||
        this.$el.closest("[inert]") ||
        document.querySelector(".q-dialog")
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat && (action !== "save" || this.canSave))
        this.$emit("action", action);
    },
    changeFeature(key, value) {
      this.$emit("update:modelValue", {
        ...this.modelValue,
        features: { ...this.features, [key]: value },
      });
    },
  },
};
</script>

<style scoped>
.command-config {
  flex: none;
  height: 58px;
  padding: 0 14px 0 10px;
  gap: 6px;
  border-bottom: 1px solid color-mix(in srgb, currentColor 10%, transparent);
}
.command-config .q-btn {
  border-radius: 8px;
  font-size: 13px;
}
.identity {
  padding: 3px;
}
.command-name {
  min-width: 0;
  font-size: 16px;
  font-weight: 600;
  color: inherit;
  padding: 7px;
  border: none;
  outline: none;
  background: transparent;
  border-radius: 7px;
}
.command-name::placeholder {
  color: inherit;
  opacity: 0.55;
  font-weight: 400;
}
.command-name:hover,
.command-name:focus {
  background: var(--transparent-bg-color);
}
.command-name:focus {
  background: color-mix(in srgb, var(--q-primary) 5%, transparent);
  box-shadow: inset 0 0 0 1px var(--q-primary),
    0 0 0 3px color-mix(in srgb, var(--q-primary) 12%, transparent);
}
.settings {
  gap: 3px;
}
.settings .q-btn {
  padding: 4px 8px;
  font-size: 12px;
  background: var(--transparent-bg-color);
}
.settings :deep(.q-icon) {
  font-size: 16px;
  margin-right: 5px;
  opacity: 0.78;
}
.summary {
  max-width: 104px;
}
.command-config .q-separator {
  margin: 17px 5px;
}
.run {
  padding: 4px 8px;
}
.run :deep(.q-icon) {
  color: var(--q-primary);
  margin-right: 2px;
}
.save {
  min-height: 32px;
  padding: 0 18px;
  font-weight: 600;
}
@media (max-width: 700px) {
  .summary {
    display: none;
  }
  .settings :deep(.q-icon) {
    margin: 0;
  }
}
</style>
