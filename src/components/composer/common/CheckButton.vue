<template>
  <Choices
    multiple
    :options="[{ label, value: true, tooltip: placeholder }]"
    :model-value="modelValue ? [true] : []"
    @update:model-value="$emit('update:modelValue', !!$event.length)"
  />
</template>
<script setup>
import Choices from "./Choices.vue";
defineProps({ label: String, placeholder: String, modelValue: Boolean });
defineEmits(["update:modelValue"]);
</script>
