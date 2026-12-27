<template>
  <div class="controls">
    <div
      v-for="{ key, label, options } in groups"
      :key="key"
      class="options"
      role="group"
      :aria-label="label"
    >
      <span>{{ label }}</span>
      <button
        v-for="option in options"
        :key="option.label"
        type="button"
        :aria-pressed="selection[key].includes(option.label)"
        :disabled="busy"
        @click="toggle(key, option.label)"
      >
        {{ option.label }}
      </button>
    </div>
    <q-btn
      unelevated
      color="primary"
      :icon="icons.length ? 'refresh' : 'auto_awesome'"
      :label="
        (icons.length ? '重新生成' : '生成') + ' ' + designs.length + ' 张'
      "
      :disable="busy || !title.trim()"
      @click="generate"
    />
  </div>
  <div v-if="icons.length" class="candidates">
    <button
      v-for="{ icon, theme, composition } in icons"
      :key="theme + composition"
      type="button"
      :aria-pressed="icon === chosen"
      @click="$emit('pick', icon)"
    >
      <img :src="icon" width="36" alt="" />
      <span>{{ theme }} · {{ composition }}</span>
    </button>
  </div>
</template>
<script setup>
import { computed, ref, onBeforeUnmount } from "vue";
import { generateIcon } from "js/commandIcon";
const { generateCandidates } = require("js/commandIcon/batch");
const { groups, designCombinations } = require("js/commandIcon/design");
const props = defineProps({
  title: String,
  preference: String,
  chosen: String,
  busy: Boolean,
});
const emit = defineEmits(["pick", "load"]);
const selection = ref(
  Object.fromEntries(
    groups.map(({ key, options }) => [key, [options[0].label]])
  )
);
const designs = computed(() => designCombinations(selection.value));
const icons = ref([]);
let closed = false;
onBeforeUnmount(() => (closed = true));

function toggle(key, label) {
  const values = selection.value[key];
  if (!values.includes(label)) values.push(label);
  else if (values.length > 1) values.splice(values.indexOf(label), 1);
}

function generate() {
  emit("load", async (progress) => {
    const plans = designs.value;
    const result = await generateCandidates(
      plans,
      (design) =>
        generateIcon(props.title, {
          design,
          style: props.preference,
          progress: plans.length === 1 ? progress : undefined,
        }),
      {
        active: () => !closed,
        progress,
        onReady(next) {
          icons.value = next;
          if (next.length === 1) emit("pick", next[0].icon);
        },
      }
    );
    if (!result) return;
    const { icons: next, note } = result;
    const picked = next.find(({ icon }) => icon === props.chosen) || next[0];
    return { icon: picked.icon, note };
  });
}
</script>
<style scoped>
.controls {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 6px 10px;
  font-size: 13px;
}
.options {
  display: grid;
  grid-template-columns: auto 1fr 1fr;
  align-items: center;
  gap: 6px;
}
.controls .q-btn {
  grid-area: 1 / 2 / 3 / 3;
  align-self: center;
  padding: 5px 10px;
  border-radius: 9px;
  font-size: 12px;
}
button {
  color: inherit;
  background: #8881;
  border: 1px solid #8883;
  border-radius: 8px;
  padding: 5px 2px;
  font-size: 12px;
  cursor: pointer;
}
button:hover:not(:disabled),
button[aria-pressed="true"] {
  background: var(--tint);
  border-color: var(--q-primary);
}
button[aria-pressed="true"] {
  color: var(--q-primary);
  font-weight: 600;
}
button:disabled {
  opacity: 0.65;
  cursor: default;
}
.candidates {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.candidates button {
  display: grid;
  place-items: center;
  gap: 4px;
  font-size: 11px;
}
</style>
