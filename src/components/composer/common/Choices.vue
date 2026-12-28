<template>
  <div
    class="choices"
    :class="{ checks: multiple }"
    :role="multiple ? 'group' : 'radiogroup'"
    :aria-label="label"
  >
    <button
      type="button"
      v-for="o in items"
      :key="o.value"
      :role="multiple ? 'checkbox' : 'radio'"
      :aria-checked="selected(o.value)"
      :disabled="o.disabled"
      :style="{ minHeight: height }"
      @click="pick(o.value)"
    >
      <q-icon
        v-if="multiple"
        :name="selected(o.value) ? 'check_box' : 'check_box_outline_blank'"
        size="17px"
      />
      <img v-if="o.icon?.includes('.png')" :src="o.icon" width="18" />
      <q-icon v-else-if="o.icon" :name="o.icon" size="16px" />
      {{ o.label }}<q-tooltip v-if="o.tooltip">{{ o.tooltip }}</q-tooltip>
    </button>
  </div>
</template>
<script setup>
import { computed } from "vue";
const props = defineProps({
  modelValue: null,
  options: Array,
  multiple: Boolean,
  label: String,
  height: { type: String, default: "32px" },
});
const emit = defineEmits(["update:modelValue"]);
const items = computed(() =>
  props.options.map((o) =>
    typeof o === "string"
      ? { label: o, value: o }
      : { ...o, value: o.value ?? o.name }
  )
);
function selected(v) {
  return props.multiple
    ? (props.modelValue || []).includes(v)
    : props.modelValue === v;
}
function pick(v) {
  const list = props.modelValue || [];
  emit(
    "update:modelValue",
    props.multiple
      ? selected(v)
        ? list.filter((i) => i !== v)
        : [...list, v]
      : v
  );
}
</script>
<style scoped>
.choices {
  display: flex;
  flex-wrap: wrap;
  padding: 4px;
  background: var(--soft, #8996a814);
  border-radius: 10px;
  gap: 4px;
  width: 100%;
}
.choices button {
  min-width: min-content;
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  white-space: nowrap;
  background: none;
  border: 1px solid transparent;
  border-radius: 7px;
  cursor: pointer;
  color: var(--hint, inherit);
  font-size: 12px;
  padding: 4px 9px;
}
.choices button[aria-checked="true"] {
  color: var(--accent, var(--q-primary));
  background: var(--sheet, var(--utools-bg-color));
  box-shadow: 0 1px 4px #20345418;
  font-weight: 600;
}
.checks {
  padding: 0;
  background: transparent;
  gap: 7px;
}
.checks button {
  border: 1px solid var(--stroke, #8595aa50);
  justify-content: flex-start;
}
.checks button[aria-checked="true"] {
  background: var(--tint, #3874eb14);
  border-color: var(--accent, var(--q-primary));
  box-shadow: none;
}
button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
