<template>
  <!-- 选项下拉按钮 -->
  <ItemList
    v-if="options.items"
    :items="options.items"
    :multiSelect="options.multiSelect"
    @emit-value="updateValBySelect"
    class="prepend-btn"
  />
  <MacAppSelector
    v-if="options.macApp"
    :prefer-id="options.macApp === 'id'"
    @select="updateValBySelect('str', $event)"
  />
  <!-- 文件选择按钮 -->
  <FileSelector
    v-if="options.dialog"
    :dialog="options.dialog"
    @emit-value="updateValBySelect"
    class="prepend-btn"
  />
  <!-- css选择按钮 -->
  <CssSelector
    v-if="options.cssSelector"
    @emit-value="updateValBySelect"
    class="prepend-btn"
  />
  <!-- 窗口选择按钮 -->
  <WindowSelector
    v-if="options.window"
    :window="options.window"
    @emit-value="updateValBySelect"
    class="prepend-btn"
  />
</template>
<script setup>
import MacAppSelector from "./MacAppSelector.vue";
import ItemList from "./ItemList.vue";
import FileSelector from "./FileSelector.vue";
import CssSelector from "./CssSelector.vue";
import WindowSelector from "./WindowSelector.vue";
defineProps({ options: Object });
const emit = defineEmits(["emit-value"]);
function updateValBySelect(...args) {
  emit("emit-value", ...args);
}
</script>
