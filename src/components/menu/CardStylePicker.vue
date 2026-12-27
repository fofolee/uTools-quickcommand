<template>
  <div class="picker">
    <div class="presets">
      <button
        v-for="[id, label, icon] in presets"
        :key="id"
        :aria-pressed="value.preset === id"
        @click="preview({ preset: id })"
      >
        <q-icon :name="icon" size="19px" />
        {{ label }}
      </button>
    </div>
    <label v-for="[key, label, min] in sliders" :key="key" class="scale">
      {{ label }}
      <q-slider
        dense
        :aria-label="label"
        :min="min"
        :max="24"
        :step="2"
        :model-value="value[key]"
        @update:model-value="preview({ [key]: $event })"
      />
      <span>{{ value[key] }} px</span>
    </label>
    <div class="fields">
      <q-checkbox
        v-for="[id, label] in fields"
        :key="id"
        dense
        size="sm"
        :label="label"
        :model-value="!value.hidden.includes(id)"
        @update:model-value="toggle(id, $event)"
      />
    </div>
    <small
      >隐藏的运行和启用按钮会在悬停时显示。五列视图仅显示图标、名称和触发方式。</small
    >
  </div>
</template>

<script>
import { activeCardAppearance } from "js/options/cardAppearance";

export default {
  data: () => ({
    presets: [
      ["classic", "经典", "dashboard"],
      ["minimal", "精简", "view_agenda"],
      ["launcher", "启动台", "apps"],
      ["outline", "线框", "crop_square"],
      ["tinted", "浅染", "gradient"],
      ["plain", "无界", "filter_center_focus"],
    ],
    sliders: [
      ["radius", "圆角", 0],
      ["gap", "间距", 4],
    ],
    fields: [
      ["trigger", "触发方式"],
      ["program", "语言"],
      ["platforms", "平台"],
      ["launch", "运行按钮"],
      ["activation", "启用开关"],
    ],
  }),
  computed: {
    value() {
      return activeCardAppearance(this.$root);
    },
  },
  methods: {
    preview(patch) {
      this.$root.previewCard = { ...this.value, ...patch };
    },
    toggle(id, show) {
      const hidden = this.value.hidden;
      this.preview({
        hidden: show ? hidden.filter((x) => x !== id) : [...hidden, id],
      });
    },
  },
};
</script>

<style scoped>
.presets,
.fields,
.scale {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-bottom: 10px;
}
button {
  display: grid;
  justify-items: center;
  gap: 3px;
  padding: 6px 0;
  background: var(--wash);
  color: inherit;
  border: 1px solid transparent;
  border-radius: 9px;
  font: inherit;
  cursor: pointer;
}
button:hover,
button[aria-pressed="true"] {
  border-color: var(--q-primary);
  background: color-mix(in srgb, var(--q-primary) 14%, transparent);
}
.scale {
  grid-template-columns: 42px 1fr 44px;
  align-items: center;
}
.scale span {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.fields {
  grid-template-columns: auto auto 1fr;
  gap: 10px;
  font-size: 12px;
}
small {
  display: block;
  opacity: 0.7;
}
</style>
