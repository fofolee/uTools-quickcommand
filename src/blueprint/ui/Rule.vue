<template>
  <div class="stack">
    <Binding label="判断值" v-model="rule.left" />
    <select aria-label="比较方式" v-model="rule.operator">
      <option v-for="(text, k) in options" :key="k" :value="k">
        {{ text }}
      </option>
    </select>
    <Binding
      v-if="!['truthy', 'falsy'].includes(rule.operator)"
      label="比较值"
      v-model="rule.right"
    />
  </div>
</template>
<script setup>
import Binding from "./Binding.vue";
import { computed } from "vue";
const props = defineProps({ modelValue: Object });
const rule = computed(() => props.modelValue);
const options = {
  truthy: "为真",
  falsy: "为假",
  "===": "等于",
  "!==": "不等于",
  ">": "大于",
  ">=": "大于或等于",
  "<": "小于",
  "<=": "小于或等于",
};
</script>
