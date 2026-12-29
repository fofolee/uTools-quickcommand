<template>
  <button
    type="button"
    class="pick line"
    :aria-label="label"
    aria-haspopup="listbox"
  >
    <q-icon :name="active?.icon || icon || 'tune'" /><span class="ellipsis">{{
      active?.label || placeholder
    }}</span
    ><q-space /><q-icon name="expand_more" />
    <q-menu
      class="composer-canvas action-menu"
      :offset="[0, 6]"
      @before-show="query = ''"
    >
      <input
        v-if="options.length > 8"
        v-model="query"
        :aria-label="'搜索' + label"
        placeholder="搜索…"
        autofocus
        @keydown.stop
      />
      <q-list dense role="listbox">
        <q-item
          v-for="o in filtered"
          :key="String(o.value)"
          clickable
          v-close-popup
          :active="o === active"
          role="option"
          :aria-selected="o === active"
          @click="emit('update:modelValue', o.value)"
        >
          <q-item-section avatar
            ><q-icon :name="o.icon || icon || 'tune'" /></q-item-section
          ><q-item-section
            >{{ o.label
            }}<small v-if="o.detail">{{ o.detail }}</small></q-item-section
          ><q-icon v-if="o === active" name="check" class="self-center" />
        </q-item>
        <q-item v-if="!filtered.length"
          ><q-item-section>暂无可用选项</q-item-section></q-item
        >
      </q-list></q-menu
    >
    <q-tooltip :delay="350">{{ active?.label || placeholder }}</q-tooltip>
  </button>
</template>
<script setup>
import { computed, ref } from "vue";
const props = defineProps({
  modelValue: null,
  label: String,
  icon: String,
  placeholder: { type: String, default: "请选择" },
  options: Array,
});
const emit = defineEmits(["update:modelValue"]);
const query = ref(""),
  active = computed(() =>
    props.options.find((o) => o.value === props.modelValue)
  ),
  filtered = computed(() =>
    props.options.filter((o) =>
      (o.label + " " + (o.detail || ""))
        .toLowerCase()
        .includes(query.value.toLowerCase())
    )
  );
</script>
<style scoped>
.pick {
  width: 100%;
  padding: 9px 10px;
  background: var(--soft);
  border: 1px solid var(--edge);
  border-radius: 10px;
  text-align: left;
}
.pick:hover {
  border-color: var(--blue);
}
.pick :deep(img) {
  object-fit: contain;
  border-radius: 4px;
}
.pick i {
  color: var(--blue);
  flex-shrink: 0;
}
</style>
