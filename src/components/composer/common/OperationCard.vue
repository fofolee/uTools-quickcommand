<template>
  <Choices
    v-if="options.length <= 6"
    :options="options"
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
  />
  <q-select
    v-else
    dense
    filled
    label="操作类型"
    :options="options"
    :model-value="modelValue"
    map-options
    emit-value
    options-dense
    @update:model-value="$emit('update:modelValue', $event)"
  />
</template>
<script setup>
import Choices from "./Choices.vue";
defineProps({
  modelValue: null,
  options: { type: Array, default: () => [] },
  square: Boolean,
  minWidth: String,
  height: String,
});
defineEmits(["update:modelValue"]);
</script>
