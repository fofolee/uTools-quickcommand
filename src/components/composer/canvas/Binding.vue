<template>
  <div class="binding">
    <div class="line">
      <b>{{ label }}</b
      ><q-space /><slot />
      <VariableMenu
        v-if="mode === '文本' && ports.length"
        :ports="ports"
        @select="insert"
      />
      <Picker
        class="kind"
        :label="label + '类型'"
        :model-value="mode"
        :options="modes"
        @update:model-value="change"
      />
    </div>
    <template v-if="mode === '引用'">
      <div class="refline">
        <Picker
          :label="label + '来源'"
          icon="link"
          :model-value="modelValue.source"
          placeholder="选择变量或上游结果"
          :options="options"
          @update:model-value="
            emit('update:modelValue', {
              ...reference($event),
              ...(modelValue.fallback !== undefined
                ? { fallback: modelValue.fallback }
                : {}),
            })
          "
        />
        <input
          v-if="modelValue.source"
          :aria-label="label + '字段'"
          placeholder="字段（可选）"
          :value="modelValue.path"
          @input="
            emit('update:modelValue', {
              ...modelValue,
              path: $event.target.value,
            })
          "
        />
        <VariableMenu
          v-if="data && typeof data === 'object'"
          :ports="ports"
          :source="modelValue.source"
          @select="update({ ...modelValue, ...$event })"
        />
      </div>
      <div v-if="modelValue.source" class="line">
        <small class="ellipsis" :title="example">{{ example }}</small
        ><q-space />
        <button class="fallback" @click="toggleFallback">
          {{ modelValue.fallback === undefined ? "设置默认值" : "移除默认值" }}
        </button>
      </div>
      <input
        v-if="modelValue.fallback !== undefined"
        aria-label="默认值"
        placeholder="结果为 null 或未定义时使用"
        :value="modelValue.fallback"
        @input="update({ ...modelValue, fallback: $event.target.value })"
      />
    </template>
    <div v-else-if="modelValue?.type === 'template'" class="chunks">
      <template v-for="(part, i) of modelValue.parts" :key="i">
        <component
          :is="multiline ? 'textarea' : 'input'"
          v-if="typeof part === 'string'"
          :rows="
            multiline ? Math.min(8, part.split('\n').length + 1) : undefined
          "
          :style="{ width: Math.max(2, part.length + 1) + 'em' }"
          :aria-label="label + ' 文本 ' + (i / 2 + 1)"
          :value="part"
          @input="setPart(i, $event.target.value)"
          @focus="cursor(i, $event)"
          @select="cursor(i, $event)"
          @blur="cursor(i, $event)"
        />
        <button
          v-else
          class="jump ellipsis"
          :title="'移除 ' + tag(part)"
          @click="remove(i)"
        >
          {{ tag(part) }} <q-icon name="close" />
        </button>
      </template>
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
    <textarea
      v-else-if="multiline && mode === '文本'"
      :aria-label="label"
      rows="3"
      :value="modelValue?.value ?? ''"
      :placeholder="placeholder"
      @blur="cursor(0, $event)"
      @select="cursor(0, $event)"
      @keyup="cursor(0, $event)"
      @click="cursor(0, $event)"
      @input="edit($event.target.value)"
    />
    <input
      v-else
      :type="mode === '数字' ? 'number' : 'text'"
      :aria-label="label"
      :value="modelValue?.value ?? ''"
      :placeholder="
        placeholder || (mode === '表达式' ? 'JavaScript 表达式' : '输入内容')
      "
      @blur="cursor(0, $event)"
      @select="cursor(0, $event)"
      @keyup="cursor(0, $event)"
      @click="cursor(0, $event)"
      @input="edit($event.target.value)"
    />
    <small
      v-if="
        mode === '引用' &&
        modelValue.source &&
        !ports.some((p) => p.id === modelValue.source)
      "
      class="danger"
      >请选择当前可用的上游输出</small
    >
    <small v-if="invalid && mode === 'JSON'" class="danger"
      >JSON 格式错误</small
    >
  </div>
</template>
<script setup>
import VariableMenu from "./VariableMenu.vue";
import { preview } from "js/composer/core/trace";
import Picker from "./Picker.vue";
import { computed, inject, ref } from "vue";
import { literal, reference, expression } from "js/composer/core/document";
import { value, print, fieldValue } from "js/composer/core/ast";
const props = defineProps({
  modelValue: Object,
  label: String,
  placeholder: String,
  multiline: Boolean,
  available: Array,
});
const emit = defineEmits(["update:modelValue"]);
const upstream = inject("upstream", ref([])),
  ports = computed(() => props.available || upstream.value);
const { values } = inject("trace", { values: new Map() });
const data = computed(() => values.get(props.modelValue?.source));
const example = computed(() => {
  if (!values.has(props.modelValue?.source)) return "运行后可预览数据";
  const path = props.modelValue.path;
  try {
    const v = fieldValue(data.value, path);
    return "上次 · " + preview(v ?? props.modelValue.fallback);
  } catch {
    return "字段路径无效";
  }
});
const update = (v) => emit("update:modelValue", v);
function toggleFallback() {
  const v = { ...props.modelValue };
  if (v.fallback === undefined) v.fallback = "";
  else delete v.fallback;
  update(v);
}
const tag = (p) =>
  (ports.value.find((x) => x.id === p.source)?.label || "来源失效") +
  (p.path ? " · " + p.path : "");
let caret;
function cursor(i, e) {
  caret = [i, e.target.selectionStart, e.target.selectionEnd];
}
function parts() {
  return props.modelValue?.parts?.slice() || [props.modelValue?.value || ""];
}
function insert(v) {
  const a = parts();
  const [i, start, end] = caret || [
    a.length - 1,
    a.at(-1).length,
    a.at(-1).length,
  ];
  if (typeof a[i] !== "string") {
    caret = null;
    return insert(v);
  }
  const text = a[i];
  a.splice(i, 1, text.slice(0, start), v, text.slice(end));
  caret = [i + 2, 0, 0];
  update({ type: "template", parts: a });
}
function setPart(i, v) {
  const a = parts();
  a[i] = v;
  update({ type: "template", parts: a });
}
function remove(i) {
  const a = parts();
  a.splice(i - 1, 3, a[i - 1] + a[i + 1]);
  caret = null;
  update(a.length === 1 ? literal(a[0]) : { type: "template", parts: a });
}
const modes = Object.entries({
  引用: "link",
  文本: "text_fields",
  数字: "numbers",
  布尔: "toggle_on",
  JSON: "data_object",
  表达式: "functions",
}).map(([value, icon]) => ({ label: value, value, icon }));
const options = computed(() => {
  const items = ports.value
    .slice()
    .reverse()
    .map((p) => ({
      value: p.id,
      label: [p.owner, p.label].filter(Boolean).join(" · "),
      detail: p.symbol,
    }));
  const seen = new Set(),
    duplicate = new Set();
  for (const { label } of items) {
    if (seen.has(label)) duplicate.add(label);
    seen.add(label);
  }
  for (const item of items) if (!duplicate.has(item.label)) item.detail = "";
  return items;
});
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
  caret = null;
  invalid.value = false;
  emit(
    "update:modelValue",
    m === "引用"
      ? reference("")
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
  grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr) auto;
  gap: 6px;
}
.refline .pick:only-child {
  grid-column: 1 / -1;
}
.refline .pick {
  color: var(--blue);
}
.chunks {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  padding: 5px;
  border: 1px solid var(--edge);
  border-radius: 10px;
  background: var(--soft);
}
.chunks input,
.chunks textarea {
  background: none;
  border: none;
  min-width: 22px;
  max-width: 100%;
  padding: 4px;
  flex-grow: 1;
}
.chunks button {
  max-width: 100%;
  padding: 5px;
}
.fallback {
  color: var(--blue);
  font-size: 12px;
  padding: 2px;
}
</style>
