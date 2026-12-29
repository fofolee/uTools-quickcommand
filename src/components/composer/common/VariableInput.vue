<template>
  <Binding
    :label="label || '参数'"
    :placeholder="placeholder"
    :multiline="multiline"
    :model-value="binding"
    @update:model-value="update"
  >
    <InputTools :options="options" @emit-value="select" />
  </Binding>
</template>
<script setup>
import { computed, inject } from "vue";
import { value, print } from "js/composer/core/ast";
import Binding from "../canvas/Binding.vue";
import InputTools from "./varinput/InputTools.vue";
import { newVarInputVal } from "js/composer/varInputValManager";
import { reference, literal, expression } from "js/composer/core/document";
const props = defineProps({
    modelValue: Object,
    label: String,
    placeholder: String,
    multiline: Boolean,
    options: { type: Object, default: () => ({}) },
    icon: String,
    noIcon: Boolean,
    disableToggleType: Boolean,
  }),
  emit = defineEmits(["update:modelValue"]);
const ports = inject(
  "upstream",
  computed(() => [])
);
const binding = computed(() => {
  const v = props.modelValue;
  if (!v || v.isString) return literal(v?.value ?? "");
  if (v.binding) return v.binding;
  const source = ports.value.find((p) => p.symbol === v.value);
  return source ? reference(source.id) : expression(v.value);
});
function select(type, value) {
  const next = props.options.appendItem
    ? (props.modelValue?.value ?? "") + value
    : value;
  emit("update:modelValue", newVarInputVal(type, next));
}
function update(v) {
  if (["reference", "template"].includes(v.type)) {
    let code = "";
    try {
      code = print(value(v, new Map(ports.value.map((p) => [p.id, p]))));
    } catch {
      /* incomplete field */
    }
    emit("update:modelValue", {
      ...newVarInputVal("var", code),
      binding: v,
    });
    return;
  }
  const text = v.type === "literal" && typeof v.value === "string";
  const data = newVarInputVal(text ? "str" : "var", v.value);
  if (v.type === "literal" && !text) data.binding = v;
  emit("update:modelValue", data);
}
</script>
