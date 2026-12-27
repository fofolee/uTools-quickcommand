<template>
  <div class="controls row items-center">
    <span>数量</span>
    <q-btn-toggle
      v-model="count"
      :disable="busy"
      :options="[1, 2, 3, 4].map((value) => ({ label: String(value), value }))"
      unelevated
      dense
    />
    <q-space />
    <q-btn
      unelevated
      color="primary"
      :icon="icons.length ? 'refresh' : 'auto_awesome'"
      :label="icons.length ? '重新生成' : '生成图标'"
      :disable="busy || !title.trim()"
      @click="generate"
    />
  </div>
  <div v-if="icons.length > 1" class="candidates">
    <button
      v-for="(icon, i) in icons"
      :key="i"
      :aria-pressed="icon === chosen"
      :aria-label="'方案 ' + (i + 1)"
      @click="$emit('pick', icon)"
    >
      <img :src="icon" width="38" alt="" />
    </button>
  </div>
</template>
<script setup>
import { ref, onBeforeUnmount } from "vue";
import { generateIcon } from "js/commandIcon";
const props = defineProps({
  title: String,
  preference: String,
  chosen: String,
  busy: Boolean,
});
const emit = defineEmits(["pick", "load"]);
const count = ref(1),
  icons = ref([]);
let closed = false;
onBeforeUnmount(() => (closed = true));

function generate() {
  emit("load", async (progress) => {
    const next = [];
    let error;
    for (let i = 1; i <= count.value && !closed; i++) {
      try {
        const result = await generateIcon(props.title, {
          style:
            props.preference +
            (count.value > 1
              ? " 独立设计方案 " + i + "，探索不同的品牌轮廓，不绘制编号。"
              : ""),
          progress: (step) =>
            progress("第 " + i + "/" + count.value + " 张 · " + step),
        });
        next.push(result.icon);
        icons.value = next.slice();
        if (next.length === 1) emit("pick", result.icon);
      } catch (e) {
        error = e;
      }
    }
    if (!next.length) throw error;
    return {
      icon: next.includes(props.chosen) ? props.chosen : next[0],
      note: error
        ? "已生成 " + next.length + " 张，其余失败：" + error.message
        : "",
    };
  });
}
</script>
<style scoped>
.controls,
.candidates {
  gap: 8px;
  font-size: 13px;
}
.controls :deep(.q-btn) {
  font-size: 12px;
  border-radius: 8px;
}
.q-btn-toggle {
  padding: 2px;
  border-radius: 10px;
  background: #8882;
}
.q-btn-toggle :deep(.q-btn) {
  width: 28px;
}
.candidates {
  display: flex;
}
.candidates button {
  display: grid;
  place-items: center;
  border-radius: 10px;
  width: 54px;
  height: 54px;
  background: #8881;
  border: 1px solid #8883;
  cursor: pointer;
}
.candidates button[aria-pressed="true"] {
  background: var(--tint);
  border-color: var(--q-primary);
}
</style>
