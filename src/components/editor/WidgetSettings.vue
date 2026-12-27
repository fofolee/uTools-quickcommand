<template>
  <div class="widget-settings">
    <div class="setting-row">
      <div>
        <strong>窗口层级</strong>
        <div class="muted">也可在桌面组件悬浮工具栏随时切换。</div>
      </div>
      <div class="segmented" role="group" aria-label="窗口层级">
        <q-btn
          flat
          dense
          no-caps
          icon="layers"
          label="普通窗口"
          :aria-pressed="!modelValue.alwaysOnTop"
          @click="update({ alwaysOnTop: false })"
        />
        <q-btn
          flat
          dense
          no-caps
          icon="push_pin"
          label="置顶窗口"
          :aria-pressed="!!modelValue.alwaysOnTop"
          @click="update({ alwaysOnTop: true })"
        />
      </div>
    </div>

    <div class="setting-row q-mt-md">
      <div>
        <strong>默认尺寸</strong>
        <div class="muted">可在桌面上拖动右下角自由调整，按本机记忆。</div>
      </div>
      <div class="row no-wrap items-center q-gutter-sm">
        <q-input
          :model-value="modelValue.width"
          type="number"
          dense
          filled
          label="宽 (px)"
          class="size-input"
          @update:model-value="onSizeInput('width', $event)"
          @blur="clampField('width')"
        />
        <q-input
          :model-value="modelValue.height"
          type="number"
          dense
          filled
          label="高 (px)"
          class="size-input"
          @update:model-value="onSizeInput('height', $event)"
          @blur="clampField('height')"
        />
      </div>
    </div>

    <div class="setting-row q-mt-md">
      <div>
        <strong>透明背景</strong>
        <div class="muted">隐藏默认卡片底色与边框，适合悬浮挂件。</div>
      </div>
      <q-toggle
        dense
        aria-label="透明背景"
        :model-value="!!modelValue.transparent"
        @update:model-value="update({ transparent: $event })"
      />
    </div>

    <div class="hint q-mt-md">
      桌面组件仅支持 HTML，不进入 uTools 搜索框；启用状态按本机保存（不同步），随插件启动显示、禁用后隐藏。如需开机自启，请在 uTools 中开启本插件的「跟随主程序同时启动」。
    </div>
  </div>
</template>

<script>
import { WIDGET_BOUNDS, WIDGET_DEFAULTS } from "js/commandRules";

export default {
  name: "WidgetSettings",
  props: {
    modelValue: {
      type: Object,
      required: true,
    },
  },
  emits: ["update:modelValue"],
  methods: {
    update(patch) {
      this.$emit("update:modelValue", {
        ...WIDGET_DEFAULTS,
        ...this.modelValue,
        ...patch,
      });
    },
    rangeFor(field) {
      return field === "width"
        ? [WIDGET_BOUNDS.minWidth, WIDGET_BOUNDS.maxWidth]
        : [WIDGET_BOUNDS.minHeight, WIDGET_BOUNDS.maxHeight];
    },
    onSizeInput(field, raw) {
      const value = Number(raw);
      if (!Number.isFinite(value)) return;
      const [min, max] = this.rangeFor(field);
      const rounded = Math.round(value);
      if (rounded >= min && rounded <= max) {
        this.update({ [field]: rounded });
      }
    },
    clampField(field) {
      const [min, max] = this.rangeFor(field);
      const current = Number(this.modelValue[field]);
      const fallback = WIDGET_DEFAULTS[field];
      const clamped = Number.isFinite(current)
        ? Math.max(min, Math.min(max, Math.round(current)))
        : fallback;
      if (clamped !== this.modelValue[field]) {
        this.update({ [field]: clamped });
      }
    },
  },
};
</script>

<style scoped>
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.muted {
  opacity: 0.68;
  font-size: 12px;
  line-height: 1.5;
}
.segmented {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border-radius: 9px;
  background: var(--transparent-bg-color);
  flex: none;
}
.segmented .q-btn {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 7px;
}
.segmented .q-btn[aria-pressed="true"] {
  background: var(--q-primary-opacity-10);
  color: var(--q-primary);
  box-shadow: inset 0 0 0 1px var(--q-primary);
}
.size-input {
  width: 96px;
}
.hint {
  padding: 9px 12px;
  border-radius: 8px;
  background: var(--transparent-bg-color);
  font-size: 12px;
  line-height: 1.6;
  opacity: 0.8;
}
</style>
