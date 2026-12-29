<template>
  <div class="line col">
    <input
      :value="modelValue"
      :aria-label="label"
      :placeholder="placeholder || label"
      @input="$emit('update:modelValue', $event.target.value)"
    />
    <button
      v-if="data && typeof data === 'object'"
      class="jump"
      :aria-label="'选择' + label"
    >
      <q-icon name="account_tree" />
      <q-menu ref="menu" class="composer-canvas action-menu">
        <div style="width: min(318px, 80vw)">
          <DataTree :data="data" @select="select" />
        </div>
      </q-menu>
      <q-tooltip :delay="350">从数据中选择</q-tooltip>
    </button>
  </div>
</template>
<script setup>
import { ref } from "vue";
import DataTree from "./DataTree.vue";
defineProps({
  data: [Object, Array],
  label: String,
  placeholder: String,
  modelValue: String,
});
const emit = defineEmits(["update:modelValue"]);
const menu = ref();
function select(path) {
  emit("update:modelValue", path);
  menu.value.hide();
}
</script>
<style scoped>
input {
  flex: 1;
  min-width: 0;
}
button {
  padding: 7px;
}
</style>
