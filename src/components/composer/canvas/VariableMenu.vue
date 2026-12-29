<template>
  <button class="insert-var" :aria-label="title" @mousedown.prevent>
    <q-icon
      :name="label ? 'link' : source ? 'account_tree' : 'data_object'"
    />{{ label }}
    <q-menu
      ref="menu"
      :no-focus="shortcut"
      :no-refocus="shortcut"
      @before-hide="emit('dismiss')"
      class="composer-canvas action-menu"
      :offset="[0, 5]"
      @before-show="active = source"
    >
      <div class="variable-menu">
        <template v-if="!active">
          <small>{{ label ? "选择来源" : "插入变量" }}</small>
          <button
            v-for="p in ports.slice().reverse()"
            :key="p.id"
            class="line"
            @click="hasTree(p.id) ? (active = p.id) : choose(p.id, '')"
          >
            <q-icon name="link" /><span class="ellipsis">{{
              [p.owner, p.label].filter(Boolean).join(" · ")
            }}</span
            ><q-space /><q-icon v-if="hasTree(p.id)" name="chevron_right" />
          </button>
        </template>
        <template v-else>
          <div class="line">
            <button v-if="!source" @click="active = null">
              <q-icon name="arrow_back" /></button
            ><small class="ellipsis"
              >{{ ports.find((p) => p.id === active)?.label }} · 上次运行</small
            >
          </div>
          <button class="jump" @click="choose(active, '')">使用整个结果</button>
          <DataTree
            :data="values.get(active)"
            @select="choose(active, $event)"
          />
        </template>
      </div>
    </q-menu>
    <q-tooltip :delay="350">{{
      shortcut ? title + ` · 按 '/' 快速插入` : title
    }}</q-tooltip>
  </button>
</template>
<script setup>
import { computed, inject, ref } from "vue";
import { reference } from "js/composer/core/document";
import DataTree from "./DataTree.vue";
const props = defineProps({
  ports: Array,
  source: String,
  label: String,
  shortcut: Boolean,
});
const title = computed(
  () => props.label || (props.source ? "选择字段" : "插入变量")
);
const emit = defineEmits(["select", "dismiss"]);
const { values } = inject("trace", { values: new Map() });
const menu = ref(),
  active = ref();
function hasTree(id) {
  const v = values.get(id);
  return v !== null && typeof v === "object";
}
function choose(id, path) {
  emit("select", { ...reference(id, path), safe: true });
  menu.value.hide();
}
defineExpose({ open: () => menu.value.show(), close: () => menu.value.hide() });
</script>
<style scoped>
.insert-var {
  padding: 5px;
  color: var(--blue);
  background: var(--wash);
}
.variable-menu {
  width: min(330px, 85vw);
  padding: 5px;
}
.variable-menu > button.line {
  width: 100%;
}
.variable-menu small {
  display: block;
  padding: 6px;
}
</style>
