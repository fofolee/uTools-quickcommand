<template>
  <button class="picker-trigger" :aria-label="label">
    <q-icon name="add" /><slot />
    <q-menu
      ref="menu"
      max-height="min(420px, 70vh)"
      :offset="[0, 5]"
      @before-show="query = ''"
      @show="search?.focus()"
    >
      <div class="browser-picker">
        <div class="search">
          <q-input
            v-model="query"
            dense
            outlined
            clearable
            ref="search"
            placeholder="搜索操作，如截图、click"
            aria-label="搜索网页操作"
            @keydown.enter.prevent="selectFirst"
          >
            <template #prepend><q-icon name="search" size="18px" /></template>
          </q-input>
        </div>
        <section v-for="group in matches" :key="group.label">
          <small>{{ group.label }}</small>
          <button
            v-for="key in group.keys"
            :key="key"
            v-close-popup
            @click="$emit('select', key)"
          >
            <q-icon :name="actions[key].icon || 'touch_app'" />{{
              actions[key].label
            }}
          </button>
        </section>
        <div v-if="!matches.length" class="q-pa-md text-center">
          没有匹配的操作
        </div>
      </div>
    </q-menu>
    <q-tooltip :delay="350">{{ label }}</q-tooltip>
  </button>
</template>

<script setup>
import { ref, computed } from "vue";
import { ubrowserOperationConfigs as actions } from "js/composer/ubrowserConfig";
defineProps({ label: String });
const emit = defineEmits(["select"]);
const search = ref(),
  query = ref(""),
  menu = ref();
function selectFirst(event) {
  if (event.isComposing || !matches.value.length) return;
  menu.value.hide();
  emit("select", matches.value[0].keys[0]);
}
const groups = [
  [
    "等待与判断",
    [
      "waitElement",
      "waitTime",
      "waitCondition",
      "whenElement",
      "whenCondition",
      "end",
    ],
  ],
  [
    "鼠标与滚动",
    [
      "click",
      "dblclick",
      "hover",
      "mousedown",
      "mouseup",
      "drop",
      "scrollToElement",
      "scrollToPosition",
    ],
  ],
  [
    "输入与表单",
    [
      "input",
      "setValue",
      "check",
      "focus",
      "inputFocused",
      "press",
      "paste",
      "file",
    ],
  ],
  [
    "提取与保存",
    ["screenshotElement", "screenshotPosition", "markdown", "pdf", "download"],
  ],
  ["坐标操作", Object.keys(actions).filter((k) => k.endsWith("At"))],
  [
    "页面与窗口",
    ["viewport", "device", "show", "hide", "devTools", "evaluate", "css"],
  ],
  ["Cookie", ["cookies", "setCookies", "removeCookies", "clearCookies"]],
];
const grouped = new Set(groups.flatMap(([, keys]) => keys));
groups.push(["其他", Object.keys(actions).filter((key) => !grouped.has(key))]);
const matches = computed(() => {
  const term = (query.value || "").trim().toLowerCase();
  return groups
    .map(([label, keys]) => ({
      label,
      keys: keys.filter((key) => {
        const a = actions[key];
        return [key, a.label, a.value, label].some((s) =>
          s.toLowerCase().includes(term)
        );
      }),
    }))
    .filter((g) => g.keys.length);
});
</script>
<style scoped>
.browser-picker {
  width: min(326px, 90vw);
  padding: 0 12px 12px;
  background: white;
}
.body--dark .browser-picker {
  background: var(--q-dark);
}
.search {
  position: sticky;
  top: 0;
  z-index: 1;
  background: inherit;
  padding: 12px 0 6px;
}
section {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 3px;
}
small {
  grid-column: 1/-1;
  opacity: 0.7;
  font-size: 12px;
  padding: 8px 6px 3px;
}
section button {
  border: 0;
  background: none;
  color: inherit;
  border-radius: 7px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 5px;
  font-size: 13px;
  cursor: pointer;
}
section button:hover,
section button:focus-visible {
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
}
section i {
  color: var(--q-primary);
  font-size: 17px;
}
</style>
