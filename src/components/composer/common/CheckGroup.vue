<template>
  <component
    :is="label ? BorderLabel : 'div'"
    :label="label"
    :icon="icon"
    :model-value="isCollapse"
  >
    <Choices
      multiple
      :options="options"
      :label="label"
      :height="height"
      :model-value="modelValue"
      @update:model-value="$emit('update:modelValue', $event)"
    />
  </component>
</template>
<script setup>
import Choices from "./Choices.vue";
import BorderLabel from "./BorderLabel.vue";
defineProps({
  modelValue: null,
  options: Array,
  label: String,
  icon: String,
  isCollapse: Boolean,
  height: String,
});
defineEmits(["update:modelValue"]);
</script>
