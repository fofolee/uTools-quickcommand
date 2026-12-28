<template>
  <CommandPicker
    v-if="f.component === 'CommandPicker' && input.type !== 'reference'"
    :model-value="modelValue"
    @update:model-value="update"
  />
  <div
    v-else-if="
      f.component === 'OptionEditor' &&
      !['reference', 'expression'].includes(modelValue?.type)
    "
    class="stack"
  >
    <b v-if="f.label">{{ f.label }}</b>
    <Field
      v-for="(child, key) in f.options"
      :key="key"
      :f="child"
      :fallback="key"
      :model-value="modelValue?.value?.[key]"
      @update:model-value="
        update({
          type: 'object',
          value: { ...modelValue?.value, [key]: $event },
        })
      "
    />
  </div>
  <div v-else-if="choices" class="stack">
    <b v-if="f.label">{{ f.label }}</b>
    <div class="switcher" :aria-label="label">
      <button
        v-for="c in choices"
        :key="String(c.value)"
        :aria-pressed="active(c.value)"
        :class="{ on: active(c.value) }"
        :title="c.tooltip || f.placeholder"
        @click="toggle(c.value)"
      >
        <q-icon
          v-if="multi"
          :name="active(c.value) ? 'check_box' : 'check_box_outline_blank'"
        />{{ c.label }}
      </button>
    </div>
  </div>
  <Binding
    v-else-if="
      ['VariableInput', 'NumberInput', 'QInput', 'OptionEditor'].includes(
        f.component
      ) || input?.type === 'reference'
    "
    :label="label"
    :model-value="input"
    :placeholder="f.placeholder"
    @update:model-value="update"
  />
  <ParamImporter
    v-else
    :config="f"
    :model-value="input?.value != null ? toOption(input) : undefined"
    @update:model-value="update(fromOption($event))"
  />
</template>
<script setup>
import { computed } from "vue";
import CommandPicker from "./CommandPicker.vue";
import Binding from "./Binding.vue";
import ParamImporter from "components/composer/param/ParamImporter.vue";
import { fromOption, toOption } from "../core/legacy";
import { literal, expression } from "../core/document";
const props = defineProps({ f: Object, fallback: String, modelValue: Object });
const emit = defineEmits(["update:modelValue"]);
const update = (v) => emit("update:modelValue", v);
const label = computed(() => props.f.label || props.fallback);
const input = computed(() => {
  const f = props.f;
  if (
    props.modelValue?.type !== "omit" &&
    props.modelValue?.value !== null &&
    props.modelValue
  )
    return props.modelValue;
  if (f.defaultValue != null) return fromOption(f.defaultValue);
  if (f.component === "NumberInput") return literal(f.min ?? 0);
  if (f.disableToggleType) return expression("");
  return literal("");
});
const multi = computed(
  () => props.f.multiple || props.f.component === "CheckGroup"
);
const choices = computed(() => {
  const f = props.f;
  if (input.value.type === "reference") return null;
  if (f.component === "CheckButton")
    return [
      { value: true, label: "开启" },
      { value: false, label: "关闭" },
    ];
  if (
    ["ButtonGroup", "CheckGroup", "QSelect"].includes(f.component) &&
    Array.isArray(f.options) &&
    f.options.length <= 7 &&
    !f.useInput
  )
    return f.options.map((c) =>
      typeof c === "object" ? c : { value: c, label: c }
    );
  return null;
});
const values = computed(() =>
  input.value.type === "array"
    ? input.value.value.map((v) => v.value)
    : Array.isArray(input.value.value)
    ? input.value.value
    : []
);
function active(v) {
  return multi.value ? values.value.includes(v) : input.value.value === v;
}
function toggle(v) {
  update(
    literal(
      !multi.value
        ? v
        : active(v)
        ? values.value.filter((x) => x !== v)
        : [...values.value, v]
    )
  );
}
</script>
<style scoped>
.switcher button {
  white-space: normal;
  min-width: 64px;
}
</style>
