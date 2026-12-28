<template>
  <div class="fields">
    <OperationCard
      v-if="action.subCommands?.length"
      :model-value="operation"
      :options="action.subCommands"
      @update:model-value="change"
    />
    <ParamInput
      v-if="schema.length"
      :configs="schema"
      :values="args"
      @update="input"
    />
    <span v-else class="muted">此操作无需填写参数</span>
    <span v-if="!action.code && schema.length" class="muted"
      >请补全参数后再运行</span
    >
  </div>
</template>
<script setup>
import { computed, onMounted } from "vue";
import OperationCard from "./common/OperationCard.vue";
import ParamInput from "./param/ParamInput.vue";
import { stringifyArgv } from "js/composer/formatString";
import { newVarInputVal } from "js/composer/varInputValManager";
const props = defineProps({ modelValue: Object });
const emit = defineEmits(["update:modelValue"]);
const action = computed(() => props.modelValue);
const operation = computed(() => action.value.subCommand || action.value.value);
function config(key) {
  const a = action.value;
  return [
    ...(a.config || []),
    ...(a.subCommands?.find((s) => s.value === key)?.config || []),
  ];
}
function initial(field) {
  return window.lodashM.cloneDeep(
    field.defaultValue ??
      (field.component === "VariableInput" ? newVarInputVal() : undefined)
  );
}
const schema = computed(() => config(operation.value));
const args = computed(() => action.value.argvs ?? schema.value.map(initial));
function input(index, value) {
  const next = [...args.value];
  next[index] = value;
  save(operation.value, next);
}
function change(key) {
  if (operation.value === key) return;
  const shared = action.value.config?.length || 0;
  save(
    key,
    config(key).map((f, i) => (i < shared ? args.value[i] : initial(f))),
    true
  );
}
function save(key, values, reset = false) {
  const a = action.value;
  const parts = Array.from(values, (v) => stringifyArgv(v));
  const empty = (v) => v == null || v === "";
  while (parts.length && empty(parts.at(-1))) parts.pop();
  const code = a.isExpression
    ? values.join("")
    : parts.some(empty)
    ? ""
    : key + "(" + parts.join(", ") + ")";
  const summary = [a.subCommands?.find((s) => s.value === key)?.label, ...parts]
    .filter((v) => v != null)
    .join(" · ")
    .slice(0, 100);
  emit("update:modelValue", {
    ...a,
    subCommand: key,
    argvs: values,
    code,
    summary,
    ...(reset ? { outputVariable: undefined, callbackFunc: undefined } : {}),
  });
}
onMounted(() => {
  if (action.value.code == null && Array.isArray(args.value))
    save(operation.value, args.value);
});
</script>
<style scoped>
.fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
</style>
