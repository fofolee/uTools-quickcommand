<template>
  <div class="condition">
    <div class="row items-center">
      <b>判断条件</b><q-space /><q-btn
        dense
        flat
        color="primary"
        :label="raw ? '可视化设置' : '编辑表达式'"
        @click="toggle"
      />
    </div>
    <q-input
      v-if="raw"
      filled
      dense
      label="条件表达式"
      :model-value="modelValue"
      @update:model-value="$emit('update:modelValue', $event)"
    >
      <template #append
        ><VariableList
          :show-function-list="true"
          @emit-value="(_, v) => $emit('update:modelValue', v)"
      /></template>
    </q-input>
    <template v-else>
      <q-input
        filled
        dense
        label="变量或表达式"
        v-model="left"
        @update:model-value="apply"
        ><template #append
          ><VariableList
            :show-function-list="true"
            @emit-value="
              (_, v) => {
                left = v;
                apply();
              }
            " /></template
      ></q-input>
      <q-select
        filled
        dense
        options-dense
        label="判断方式"
        v-model="operator"
        :options="operators"
        emit-value
        map-options
        @update:model-value="apply"
      />
      <VariableInput
        v-if="operator"
        :model-value="right"
        label="比较值"
        no-icon
        @update:model-value="
          (v) => {
            right = v;
            apply();
          }
        "
      />
      <small class="muted">{{
        operator
          ? "比较文字用文本，比较数字或变量用表达式。"
          : "值为真时执行此分支。"
      }}</small>
    </template>
  </div>
</template>
<script setup>
import { ref } from "vue";
import { parseExpression } from "@babel/parser";
import VariableList from "../common/varinput/VariableList.vue";
import VariableInput from "../common/VariableInput.vue";
import {
  newVarInputVal,
  stringifyVarInputVal,
} from "js/composer/varInputValManager";
const props = defineProps({ modelValue: String });
const emit = defineEmits(["update:modelValue"]);
const operators = Object.entries({
  "": "为真",
  "===": "等于",
  "!==": "不等于",
  ">": "大于",
  ">=": "大于或等于",
  "<": "小于",
  "<=": "小于或等于",
}).map(([value, label]) => ({ value, label }));
const raw = ref(false),
  left = ref(""),
  operator = ref(""),
  right = ref(newVarInputVal());
function read() {
  const code = props.modelValue || "";
  left.value = code;
  operator.value = "";
  try {
    const ast = parseExpression(code);
    if (
      ast.type === "BinaryExpression" &&
      operators.some((o) => o.value === ast.operator)
    ) {
      operator.value = ast.operator;
      left.value = code.slice(ast.left.start, ast.left.end);
      const r = ast.right;
      right.value =
        r.type === "StringLiteral"
          ? newVarInputVal("str", r.value)
          : newVarInputVal("var", code.slice(r.start, r.end));
    }
  } catch {
    raw.value = true;
  }
}
function toggle() {
  raw.value = !raw.value;
  if (!raw.value) read();
}
function apply() {
  const rhs = stringifyVarInputVal(right.value);
  const wrap = (s) =>
    /^[\w$.]+$/.test(s) || /^"[^"]*"$/.test(s) ? s : "(" + s + ")";
  emit(
    "update:modelValue",
    operator.value
      ? wrap(left.value) + " " + operator.value + " " + wrap(rhs)
      : left.value
  );
}
read();
</script>
<style scoped>
.condition {
  display: grid;
  gap: 9px;
}
</style>
