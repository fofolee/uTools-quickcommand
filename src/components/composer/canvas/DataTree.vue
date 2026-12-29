<template>
  <div v-for="[key, v] of rows" :key="key" class="tree-row">
    <div class="line">
      <button
        v-if="v && typeof v === 'object'"
        :aria-label="'展开 ' + key"
        @click="open[key] = !open[key]"
      >
        <q-icon :name="open[key] ? 'expand_more' : 'chevron_right'" />
      </button>
      <span v-else class="indent" />
      <button
        class="line col"
        :disabled="!pathFor(key)"
        @click="$emit('select', pathFor(key))"
      >
        <b>{{
          Array.isArray(data) && key !== "length"
            ? "第 " + (Number(key) + 1) + " 项"
            : key === "length" && Array.isArray(data)
            ? "数量"
            : key
        }}</b
        ><small class="ellipsis">{{ preview(v) }}</small>
      </button>
    </div>
    <DataTree
      v-if="open[key]"
      :data="v"
      :path="pathFor(key)"
      @select="$emit('select', $event)"
    />
  </div>
  <button v-if="all.length > limit" class="jump" @click="limit += 30">
    更多字段
  </button>
</template>
<script setup>
import { computed, ref } from "vue";
import { preview } from "js/composer/core/trace";
const props = defineProps({
  data: [Object, Array],
  path: { type: String, default: "" },
});
defineEmits(["select"]);
const open = ref(Object.create(null)),
  limit = ref(30);
const all = computed(() =>
  Array.isArray(props.data)
    ? [["length", props.data.length], ...Object.entries(props.data)]
    : Object.entries(props.data || {})
);
const rows = computed(() => all.value.slice(0, limit.value));
function pathFor(k) {
  if (Array.isArray(props.data) && /^\d+$/.test(k))
    return props.path + "[" + k + "]";
  if (!/^[\p{L}$_][\p{L}\d_$]*$/u.test(k))
    return props.path + "[" + JSON.stringify(k) + "]";
  return (props.path ? props.path + "." : "") + k;
}
</script>
<style scoped>
.tree-row .tree-row {
  margin-left: 16px;
  border-left: 1px solid var(--edge);
}
.tree-row button {
  padding: 6px;
  text-align: left;
}
.indent {
  width: 26px;
}
.tree-row b {
  flex-shrink: 0;
  font-size: 13px;
  max-width: 155px;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
