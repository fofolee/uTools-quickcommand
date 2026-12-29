<template>
  <div class="stack">
    <Binding label="判断值" v-model="rule.left" />
    <Picker
      label="比较方式"
      icon="compare_arrows"
      v-model="rule.operator"
      :options="
        Object.entries(options).map(([value, label]) => ({ label, value }))
      "
    />
    <Binding
      v-if="!['truthy', 'falsy', 'empty', 'nonempty'].includes(rule.operator)"
      label="比较值"
      v-model="rule.right"
    />
  </div>
</template>
<script setup>
import Picker from "./Picker.vue";
import Binding from "./Binding.vue";
import { computed } from "vue";
const props = defineProps({ modelValue: Object });
const rule = computed(() => props.modelValue);
const options = {
  truthy: "为真",
  falsy: "为假",
  empty: "列表或文本为空",
  nonempty: "列表或文本不为空",
  "===": "等于",
  "!==": "不等于",
  ">": "大于",
  ">=": "大于或等于",
  "<": "小于",
  "<=": "小于或等于",
};
</script>
