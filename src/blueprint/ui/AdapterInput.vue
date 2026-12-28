<template>
  <Binding
    :label="label || '参数'"
    :placeholder="placeholder"
    :model-value="binding"
    @update:model-value="update"
    ><slot
  /></Binding>
</template>
<script setup>
import { computed, inject } from "vue";
import Binding from "./Binding.vue";
import { newVarInputVal } from "js/composer/varInputValManager";
import { reference, literal, expression } from "../core/document";
const props = defineProps({
    modelValue: Object,
    label: String,
    placeholder: String,
  }),
  emit = defineEmits(["update:modelValue"]);
const ports = inject("upstream");
const binding = computed(() => {
  const v = props.modelValue;
  if (!v || v.isString) return literal(v?.value ?? "");
  if (v.binding) return v.binding;
  const source = ports.value.find((p) => p.symbol === v.value);
  return source ? reference(source.id) : expression(v.value);
});
function update(v) {
  if (v.type === "reference") {
    const p = ports.value.find((p) => p.id === v.source);
    const field =
      v.path && !v.path.startsWith("[") && !v.path.startsWith(".")
        ? "." + v.path
        : v.path;
    emit("update:modelValue", {
      ...newVarInputVal("var", p ? p.symbol + field : ""),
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
