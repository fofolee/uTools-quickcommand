<template>
  <section class="field-section">
    <button type="button" :aria-expanded="!closed" @click="toggle">
      <q-icon v-if="icon" :name="icon" />{{ label
      }}<q-icon :name="closed ? 'expand_more' : 'expand_less'" />
    </button>
    <div v-show="!closed" class="fields"><slot /></div>
  </section>
</template>
<script setup>
import { ref, watch } from "vue";
const props = defineProps({
  label: String,
  icon: String,
  modelValue: { type: Boolean, default: true },
});
const emit = defineEmits(["update:modelValue"]);
const closed = ref(props.modelValue);
watch(
  () => props.modelValue,
  (v) => (closed.value = v)
);
function toggle() {
  closed.value = !closed.value;
  emit("update:modelValue", closed.value);
}
</script>
<style scoped>
.field-section {
  min-width: 0;
  width: 100%;
}
.field-section button {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  cursor: pointer;
  background: none;
  border: none;
  font-weight: 550;
  color: inherit;
  padding: 7px 0;
  font-size: 13px;
}
.field-section button i:last-child {
  margin-left: auto;
}
.fields {
  padding: 6px 0;
}
</style>
