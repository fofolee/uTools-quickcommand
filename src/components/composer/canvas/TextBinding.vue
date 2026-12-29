<template>
  <div
    ref="box"
    :class="{ chunks: mixed, multiline }"
    @click.self="focus(parts.length - 1)"
  >
    <template v-for="(part, i) in parts" :key="i">
      <component
        v-if="typeof part === 'string'"
        :is="multiline ? 'textarea' : 'input'"
        :data-part="i"
        :size="
          mixed && !multiline ? Math.max(1, Array.from(part).length) : undefined
        "
        :aria-label="mixed ? label + ' 文本 ' + (i / 2 + 1) : label"
        :placeholder="mixed ? '' : placeholder || '输入内容'"
        :rows="multiline ? (mixed ? 1 : 3) : undefined"
        :value="part"
        @input="edit(i, $event)"
        @focus="cursor(i, $event)"
        @blur="cursor(i, $event)"
        @select="cursor(i, $event)"
        @mouseup="cursor(i, $event)"
        @keyup="cursor(i, $event)"
        @click="
          cursor(i, $event);
          if (slash) emit('dismiss');
        "
        @keydown="navigate(i, $event)"
      />
      <button
        v-else
        type="button"
        class="jump ellipsis"
        @mousedown.prevent
        @click="remove(i)"
      >
        {{ tag(part) }}<q-icon name="close" />
        <q-tooltip :delay="350">{{ "移除 " + tag(part) }}</q-tooltip>
      </button>
    </template>
  </div>
</template>
<script setup>
import { computed, ref, nextTick } from "vue";
import { literal } from "js/composer/core/document";
const props = defineProps({
  modelValue: Object,
  ports: Array,
  label: String,
  placeholder: String,
  multiline: Boolean,
});
const emit = defineEmits(["update:modelValue", "slash", "dismiss"]);
const box = ref();
const mixed = computed(() => props.modelValue?.type === "template");
const parts = computed(() =>
  mixed.value ? props.modelValue.parts : [props.modelValue?.value ?? ""]
);
const tag = (p) =>
  (props.ports.find((x) => x.id === p.source)?.label || "来源失效") +
  (p.path ? " · " + p.path : "");
let caret, slash;
function cursor(i, e) {
  caret = [i, e.target.selectionStart, e.target.selectionEnd];
}
function focus(i, pos) {
  nextTick(() => {
    const el = box.value?.querySelector('[data-part="' + i + '"]');
    if (!el) return;
    el.focus({ preventScroll: true });
    const at = pos ?? el.value.length;
    el.setSelectionRange(at, at);
  });
}
function update(a) {
  emit(
    "update:modelValue",
    a.length === 1 ? literal(a[0]) : { type: "template", parts: a }
  );
}
function edit(i, e) {
  const a = parts.value.slice();
  a[i] = e.target.value;
  update(a);
  cursor(i, e);
  if (e.data === "/" && !e.isComposing && props.ports.length) {
    slash = [i, caret[1] - 1, caret[1]];
    emit("slash");
  } else if (slash) {
    slash = null;
    emit("dismiss");
  }
}
function insert(v) {
  const a = parts.value.slice();
  const last = a.length - 1;
  const [i, start, end] = slash ||
    caret || [last, a[last].length, a[last].length];
  slash = null;
  const text = a[i];
  if (typeof text !== "string") return;
  a.splice(i, 1, text.slice(0, start), v, text.slice(end));
  update(a);
  focus(i + 2, 0);
}
function remove(i) {
  const a = parts.value.slice(),
    pos = a[i - 1].length;
  a.splice(i - 1, 3, a[i - 1] + a[i + 1]);
  update(a);
  focus(i - 1, pos);
}
function navigate(i, e) {
  const el = e.target;
  if (e.isComposing || e.shiftKey || el.selectionStart !== el.selectionEnd)
    return;
  if (slash && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
    slash = null;
    emit("dismiss");
  }
  if (
    i > 0 &&
    !el.selectionStart &&
    ["ArrowLeft", "Backspace"].includes(e.key)
  ) {
    e.preventDefault();
    if (e.key === "Backspace") remove(i - 1);
    else focus(i - 2);
  } else if (
    i + 1 < parts.value.length &&
    el.selectionEnd === el.value.length &&
    ["ArrowRight", "Delete"].includes(e.key)
  ) {
    e.preventDefault();
    if (e.key === "Delete") remove(i + 1);
    else focus(i + 2, 0);
  }
}
defineExpose({
  insert,
  cancel: () => {
    slash = null;
  },
});
</script>
<style scoped>
div {
  min-width: 0;
}
.chunks {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
  border: 1px solid var(--edge);
  border-radius: 8px;
  background: var(--soft);
  padding: 5px 8px;
  cursor: text;
}
.chunks:focus-within {
  border-color: var(--blue);
}
.chunks input,
.chunks textarea {
  min-width: 3px;
  max-width: 100%;
  width: auto;
  field-sizing: content;
  font: inherit;
  font-size: 13px;
  line-height: 21px;
  min-height: 24px;
  border: 0;
  outline: none;
  background: none;
  padding: 0;
  resize: none;
}
.chunks :last-child {
  flex-grow: 1;
}
.chunks button {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 100%;
  padding: 3px 6px;
  font-size: 12px;
}
.chunks button i {
  font-size: 14px;
}
.chunks.multiline {
  min-height: 78px;
  align-content: start;
}
</style>
