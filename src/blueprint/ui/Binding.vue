<template>
  <div class="binding">
    <div class="line">
      <b>{{ label }}</b
      ><q-space /><select
        :value="mode"
        :aria-label="label + '类型'"
        @change="change($event.target.value)"
      >
        <option v-for="m in modes" :key="m">{{ m }}</option>
      </select>
    </div>
    <div v-if="mode === '引用'" class="refline">
      <select
        :aria-label="label + '来源'"
        :value="modelValue.source"
        @change="emit('update:modelValue', reference($event.target.value))"
      >
        <option disabled value="">选择来源</option>
        <option v-for="p in ports" :key="p.id" :value="p.id">
          {{ p.owner ? p.owner + " · " : "" }}{{ p.label }}
        </option>
      </select>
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
    <select
      v-else-if="mode === '布尔'"
      :aria-label="label"
      :value="String(modelValue.value)"
      @change="
        emit('update:modelValue', literal($event.target.value === 'true'))
      "
    >
      <option value="true">是</option>
      <option value="false">否</option>
    </select>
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
import { computed, inject, ref } from "vue";
import { literal, reference, expression } from "../core/document";
import { value, print } from "../core/ast";
const props = defineProps({
  modelValue: Object,
  label: String,
  placeholder: String,
  available: Array,
});
const emit = defineEmits(["update:modelValue"]);
const upstream = inject("upstream", ref([])),
  ports = computed(() => props.available || upstream.value);
const modes = ["文本", "数字", "布尔", "引用", "JSON", "表达式"];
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
.line select {
  width: auto;
  background: var(--wash);
  color: var(--blue);
  border: 0;
  min-height: 25px;
  padding: 3px 6px;
  font-size: 12px;
}
.refline {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
  gap: 6px;
}
.refline select {
  color: var(--blue);
}
</style>
