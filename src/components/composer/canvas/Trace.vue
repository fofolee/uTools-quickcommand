<template>
  <div v-if="row" class="stack trace">
    <div class="line">
      <small>上次运行 · 仅供查看</small>
      <q-space />
      <button class="jump" @click="clear">清除调试数据</button>
    </div>
    <div v-if="record.count > 1" class="line">
      <button :disabled="index === 0" aria-label="上一次" @click="offset++">
        <q-icon name="chevron_left" />
      </button>
      第 {{ record.count - offset }} / {{ record.count }} 次
      <button :disabled="!offset" aria-label="下一次" @click="offset--">
        <q-icon name="chevron_right" />
      </button>
      <small v-if="record.count > 100">保留最近 100 次</small>
    </div>
    <section v-if="row.error" class="danger" role="alert">
      <b>运行错误</b>
      <div class="entry">
        <pre>{{ row.error }}</pre>
      </div>
    </section>
    <section v-for="group in groups" :key="group.title">
      <b>{{ group.title }}</b>
      <div v-for="([label, v], i) of group.items" :key="i" class="entry">
        <small>{{ label }}</small>
        <pre>{{ format(v) }}</pre>
      </div>
    </section>
    <small v-if="!groups.length && !row.error"
      >已进入此节点，没有记录到参数或返回值。</small
    >
  </div>
</template>
<script setup>
import { inject, computed, ref, watch } from "vue";
import { fields, lookup } from "js/composer/catalog";
const props = defineProps({ n: Object });
const { records, clear } = inject("trace");
const record = computed(() => records.get(props.n.id));
const offset = ref(0);
watch(record, () => (offset.value = 0));
const index = computed(() => record.value.visits.length - 1 - offset.value);
const row = computed(() => record.value?.visits[index.value]);
const format = (v) =>
  typeof v === "boolean"
    ? v
      ? "是"
      : "否"
    : typeof v === "string"
    ? v
    : JSON.stringify(v, null, 2) ?? "未返回";
const groups = computed(() => {
  const { inputs, outputs, steps, rounds } = row.value;
  const n = props.n;
  const schema =
    n.kind === "task" ? fields(lookup(n.definition || n.op), n.op) : [];
  const groups = [];
  if (inputs.length)
    groups.push({
      title: n.kind === "branch" ? "判断结果" : "输入",
      items: inputs.map(([k, v]) => [
        Number(k) ? schema[Number(k) - 1]?.label || "参数 " + k : k,
        v,
      ]),
    });
  if (steps.length)
    groups.push({
      title:
        n.kind === "repeat"
          ? "循环 · " + rounds + " 轮" + (rounds > 100 ? "（最近 100 轮）" : "")
          : "执行路径",
      items: steps.map((s, i) => [
        n.kind === "repeat"
          ? "第 " + (rounds - steps.length + i + 1) + " 轮"
          : s.label,
        s.values.length ? Object.fromEntries(s.values) : "已进入",
      ]),
    });
  if (outputs.length) groups.push({ title: "输出", items: outputs });
  return groups;
});
</script>
<style scoped>
.trace section {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.entry {
  padding: 9px 12px;
  background: var(--soft);
  border-radius: 10px;
  min-width: 0;
}
.entry pre {
  margin: 3px 0 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 240px;
  overflow: auto;
  user-select: text;
  font-size: 13px;
}
</style>
