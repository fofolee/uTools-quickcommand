<template>
  <div class="line name" @click.stop="emit('select')">
    <input
      v-if="editing"
      class="nodrag"
      ref="field"
      @click.stop
      aria-label="节点名称"
      v-model="text"
      @blur="finish"
      @keydown.enter.prevent="$event.target.blur()"
      @keydown.esc.stop="editing = false"
    />
    <template v-else
      ><strong class="ellipsis"
        >{{ n.label }}<q-tooltip :delay="500">{{ n.label }}</q-tooltip></strong
      >
      <button class="nodrag" aria-label="编辑名称" @click.stop="edit">
        <q-icon name="edit" size="14px" /><q-tooltip :delay="350"
          >修改名称</q-tooltip
        >
      </button></template
    >
  </div>
</template>
<script setup>
import { ref, nextTick } from "vue";
const props = defineProps({ n: Object }),
  emit = defineEmits(["select", "rename"]);
const editing = ref(false),
  text = ref(""),
  field = ref();
function edit() {
  emit("select");
  text.value = props.n.label;
  editing.value = true;
  nextTick(() => field.value?.select());
}
function finish() {
  if (editing.value && text.value.trim()) emit("rename", text.value.trim());
  editing.value = false;
}
</script>
<style scoped>
.name {
  flex: 1;
  gap: 3px;
}
.name button {
  color: var(--sub);
  padding: 3px;
}
.name button:hover {
  color: var(--blue);
}
.name input {
  padding: 4px;
  min-height: 28px;
}
</style>
