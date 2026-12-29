<template>
  <div class="binding">
    <div class="line">
      <b>{{ label }}</b
      ><q-space /><slot />
      <Picker
        class="kind"
        :label="label + '类型'"
        :model-value="mode"
        :options="modes"
        @update:model-value="change"
      />
    </div>
    <div v-if="mode === '引用'" class="refline">
      <Picker
        :label="label + '来源'"
        icon="link"
        :model-value="modelValue.source"
        placeholder="选择来源"
        :options="options"
        @update:model-value="emit('update:modelValue', reference($event))"
      />
      <input
        :aria-label="label + '字段'"
        placeholder="字段（可选）"
        :value="modelValue.path"
        @input="
          emit(
            'update:modelValue',
            reference(modelValue.source, $event.target.value)
          )
        "
      />
    </div>
    <div v-else-if="mode === '布尔'" class="switcher">
      <button
        v-for="b in [true, false]"
        :key="String(b)"
        :class="{ on: modelValue.value === b }"
        @click="emit('update:modelValue', literal(b))"
      >
        <q-icon :name="b ? 'check' : 'close'" /> {{ b ? "是" : "否" }}
      </button>
    </div>
    <textarea
      v-else-if="mode === 'JSON'"
      :aria-label="label"
      rows="3"
      :value="jsonText"
      @input="json($event.target.value)"
    />
    <input
      v-else
      :type="mode === '数字' ? 'number' : 'text'"
      :aria-label="label"
      :value="modelValue?.value ?? ''"
      :placeholder="
        placeholder || (mode === '表达式' ? 'JavaScript 表达式' : '输入内容')
      "
      @input="edit($event.target.value)"
    />
    <small
      v-if="mode === '引用' && !ports.some((p) => p.id === modelValue.source)"
      class="danger"
      >请选择当前可用的上游输出</small
    >
    <small v-if="invalid && mode === 'JSON'" class="danger"
      >JSON 格式错误</small
    >
  </div>
</template>
<script setup>
import Picker from "./Picker.vue";
import { computed, inject, ref } from "vue";
import { literal, reference, expression } from "js/composer/core/document";
import { value, print } from "js/composer/core/ast";
const props = defineProps({
  modelValue: Object,
  label: String,
  placeholder: String,
  available: Array,
});
const emit = defineEmits(["update:modelValue"]);
const upstream = inject("upstream", ref([])),
  ports = computed(() => props.available || upstream.value);
const modes = Object.entries({
  引用: "link",
  文本: "text_fields",
  数字: "numbers",
  布尔: "toggle_on",
  JSON: "data_object",
  表达式: "functions",
}).map(([value, icon]) => ({ label: value, value, icon }));
const options = computed(() =>
  ports.value
    .slice()
    .reverse()
    .map((p) => ({
      value: p.id,
      label: [p.owner, p.label].filter(Boolean).join(" · "),
      detail: p.symbol,
    }))
);
const invalid = ref(false);
const mode = computed(() => {
  const v = props.modelValue;
  if (v?.type === "invalid") return "JSON";
  if (v?.type === "reference") return "引用";
  if (v?.type === "expression") return "表达式";
  return (
    { number: "数字", boolean: "布尔", object: "JSON" }[typeof v?.value] ||
    "文本"
  );
});
const jsonText = computed(() => {
  if (props.modelValue?.type === "invalid") return props.modelValue.value;
  if (props.modelValue?.type === "literal")
    return JSON.stringify(props.modelValue.value);
  try {
    return print(
      value(props.modelValue, new Map(ports.value.map((p) => [p.id, p])))
    );
  } catch {
    return "";
  }
});
function change(m) {
  invalid.value = false;
  emit(
    "update:modelValue",
    m === "引用"
      ? reference(ports.value.at(-1)?.id || "")
      : m === "表达式"
      ? expression(String(props.modelValue?.value ?? ""))
      : literal(
          m === "数字"
            ? Number(props.modelValue?.value) || 0
            : m === "布尔"
            ? true
            : m === "JSON"
            ? []
            : ""
        )
  );
}
function edit(s) {
  emit(
    "update:modelValue",
    mode.value === "表达式"
      ? expression(s)
      : literal(mode.value === "数字" ? Number(s) : s)
  );
}
function json(s) {
  try {
    emit("update:modelValue", literal(JSON.parse(s)));
    invalid.value = false;
  } catch {
    emit("update:modelValue", { type: "invalid", value: s });
    invalid.value = true;
  }
}
</script>
<style scoped>
.binding {
  min-width: 0;
  display: grid;
  gap: 6px;
}
.line .kind {
  width: auto;
  border: none;
  padding: 4px 6px;
  background: var(--wash);
  color: var(--blue);
  font-size: 12px;
}
.refline {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
  gap: 6px;
}
.refline .pick {
  color: var(--blue);
}
</style>
