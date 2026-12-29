<template>
  <div
    v-if="
      f.layout === 'condition' &&
      input?.type === 'object' &&
      config?.operator?.type === 'literal'
    "
    class="stack"
  >
    <b>{{ f.label }}</b>
    <FieldPath
      label="判断字段"
      placeholder="字段名，留空使用整项"
      :data="example"
      :model-value="config.field?.value"
      @update:model-value="edit('field', literal($event))"
    />
    <Picker
      label="匹配方式"
      :options="operators"
      :model-value="config.operator.value"
      @update:model-value="edit('operator', literal($event))"
    />
    <Binding
      v-if="!['empty', 'present'].includes(config.operator.value)"
      label="比较值"
      :model-value="config.value"
      @update:model-value="edit('value', $event)"
    />
  </div>
  <div
    v-else-if="f.layout === 'project' && input?.type === 'array'"
    class="stack"
  >
    <div class="line">
      <b>字段映射</b><q-space /><button class="jump" @click="add">
        <q-icon name="add" /> 添加字段
      </button>
    </div>
    <div class="line" v-for="(row, i) of config" :key="i">
      <FieldPath
        :label="'来源字段 ' + (i + 1)"
        placeholder="来源字段"
        :data="example"
        :model-value="row.value.from?.value"
        @update:model-value="change(i, 'from', $event)"
      />
      <q-icon name="arrow_forward" />
      <input
        class="col"
        :aria-label="'新字段名 ' + (i + 1)"
        placeholder="新字段名"
        :value="row.value.to?.value"
        @input="change(i, 'to', $event.target.value)"
      />
      <button
        v-if="config.length > 1"
        :aria-label="'移除字段 ' + (i + 1)"
        @click="remove(i)"
      >
        <q-icon name="close" />
      </button>
    </div>
    <small>{{
      config.length === 1
        ? "新字段名留空时直接取值。"
        : "只保留上面列出的字段。"
    }}</small>
  </div>
  <div
    v-else-if="
      f.layout === 'index' &&
      input?.type === 'literal' &&
      typeof config === 'number'
    "
    class="stack"
  >
    <div class="switcher">
      <button
        v-for="[n, title] of [
          [0, '第一项'],
          [-1, '最后一项'],
          [1, '指定项'],
        ]"
        :key="n"
        :class="{ on: n === 1 ? custom : !custom && n === config }"
        @click="position(n)"
      >
        {{ title }}
      </button>
    </div>
    <label v-if="custom"
      >第几项<input
        type="number"
        min="1"
        :value="config + 1"
        @input="updateIndex($event.target.value)"
    /></label>
  </div>
  <div
    v-else-if="f.layout === 'field' && input?.type === 'literal'"
    class="stack"
  >
    <b>{{ f.label }}</b>
    <FieldPath
      :label="f.label"
      :data="example"
      :model-value="config"
      @update:model-value="emit('update', literal($event))"
    />
  </div>
  <template v-else>
    <Field
      :f="f"
      :model-value="input"
      @update:model-value="emit('update', $event)"
    />
    <button
      v-if="['condition', 'project'].includes(f.layout)"
      class="jump"
      @click="emit('update', fromOption(f.defaultValue))"
    >
      改用可视化设置
    </button>
  </template>
</template>
<script setup>
import { computed, inject, ref } from "vue";
import { literal } from "js/composer/core/document";
import { fromOption } from "js/composer/core/legacy";
import { fieldValue } from "js/composer/core/ast";
import Binding from "./Binding.vue";
import Picker from "./Picker.vue";
import Field from "./Field.vue";
import FieldPath from "./FieldPath.vue";
const props = defineProps({ f: Object, input: Object, source: Object });
const emit = defineEmits(["update"]);
const { values } = inject("trace");
const config = computed(() => props.input?.value);
const example = computed(() => {
  const s = props.source;
  let v;
  try {
    if (s?.type === "reference")
      v = fieldValue(values.get(s.source)?.data, s.path);
    else if (s?.type === "literal") v = s.value;
    else if (s?.type === "expression") v = JSON.parse(s.value);
  } catch {
    return null;
  }
  if (Array.isArray(v)) v = v.find((item) => item && typeof item === "object");
  return v && typeof v === "object" ? v : null;
});
const operators = Object.entries({
  "===": "等于",
  "!==": "不等于",
  ">": "大于",
  "<": "小于",
  ">=": "大于等于",
  "<=": "小于等于",
  includes: "包含",
  startsWith: "开头是",
  endsWith: "结尾是",
  empty: "为空",
  present: "不为空",
}).map(([value, label]) => ({ value, label }));
function edit(key, v) {
  const value = { ...config.value, [key]: v };
  if (
    key === "field" &&
    example.value &&
    value.value?.type === "literal" &&
    value.value.value === ""
  ) {
    try {
      const kind = typeof fieldValue(example.value, v.value);
      if (kind === "number") value.value = literal(0);
      if (kind === "boolean") value.value = literal(true);
    } catch {
      /* The path can be incomplete while typing. */
    }
  }
  if (key === "operator" && ["empty", "present"].includes(v.value))
    value.value = literal("");
  emit("update", { type: "object", value });
}
function change(i, k, v) {
  const rows = config.value.slice();
  rows[i] = { type: "object", value: { ...rows[i].value, [k]: literal(v) } };
  emit("update", { type: "array", value: rows });
}
function add() {
  emit("update", {
    type: "array",
    value: [...config.value, fromOption({ from: "", to: "" })],
  });
}
function remove(i) {
  emit("update", {
    type: "array",
    value: config.value.filter((_, j) => i !== j),
  });
}
const custom = ref(![0, -1].includes(config.value));
function position(index) {
  custom.value = index === 1;
  emit("update", literal(custom.value ? 0 : index));
}
function updateIndex(v) {
  if (Number.isSafeInteger(+v) && +v >= 1) emit("update", literal(+v - 1));
}
</script>
<style scoped>
.line input {
  min-width: 0;
}
</style>
