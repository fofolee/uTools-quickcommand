<template>
  <aside class="library">
    <header class="row no-wrap items-center">
      <b>节点库</b><q-space /><q-btn
        flat
        dense
        icon="first_page"
        aria-label="收起节点库"
        @click="$emit('close')"
      />
    </header>
    <q-input
      dense
      borderless
      clearable
      placeholder="搜索节点或拼音"
      v-model="query"
      ref="search"
      class="search"
      ><template #prepend><q-icon name="search" size="18px" /></template
    ></q-input>
    <div class="groups">
      <section v-for="g in groups" :key="g.label">
        <button class="category" @click="open[g.label] = !open[g.label]">
          <q-icon :name="g.icon" size="17px" />{{ g.label }}<q-space /><q-icon
            :name="query || open[g.label] ? 'expand_less' : 'expand_more'"
          />
        </button>
        <template v-if="query || open[g.label]">
          <button
            v-for="a in g.commands"
            :key="a.value"
            class="item"
            draggable="true"
            @dragstart="$event.dataTransfer.setData('qc-node', a.value)"
            @click="$emit('insert', a.value)"
          >
            <q-icon
              :name="g.label === '常用节点' ? icons[a.value] : g.icon"
              size="15px"
            />{{ a.label }}<q-space /><q-icon class="more" name="add" />
          </button>
        </template>
      </section>
      <p v-if="!groups.length" class="muted q-pa-md">没有匹配的节点</p>
    </div>
    <footer>点击添加 · 拖到画布定位</footer>
  </aside>
</template>
<script setup>
import { computed, reactive, ref } from "vue";
import {
  commandCategories,
  findCommandByValue as find,
} from "js/composer/composerConfig";
const props = defineProps({ targets: Array });
defineEmits(["close", "insert"]);
const icons = {
  "console.log": "chat_bubble_outline",
  condition: "call_split",
  loop: "repeat",
  "quickcomposer.invoke": "extension",
  injectJs: "code",
  return: "keyboard_return",
};
const query = ref(""),
  search = ref(),
  open = reactive({ 常用节点: true, 调用子流程: true });
const groups = computed(() => {
  const q = query.value?.trim().toLowerCase();
  const all = props.targets.length
    ? [
        {
          label: "调用子流程",
          icon: "functions",
          commands: props.targets.map((f) => ({
            label: f.label,
            value: "flow:" + f.id,
          })),
        },
        ...commandCategories,
      ]
    : commandCategories;
  if (!q)
    return [
      {
        label: "常用节点",
        icon: "star_outline",
        commands: [
          "console.log",
          "condition",
          "loop",
          "quickcomposer.invoke",
          "injectJs",
          "return",
        ].map(find),
      },
      ...all,
    ];
  return all
    .map((g) => ({
      ...g,
      commands: g.commands.filter(
        (a) =>
          a.label?.includes(q) ||
          a.value.toLowerCase().includes(q) ||
          window.pinyinMatch?.match(a.label, q)
      ),
    }))
    .filter((g) => g.commands.length);
});
defineExpose({
  focus: () => {
    query.value = "";
    search.value.focus();
  },
});
</script>
<style scoped>
.library {
  width: 212px;
  display: flex;
  flex-direction: column;
  background: var(--sheet);
  border-right: 1px solid var(--stroke);
}
header {
  padding: 10px 12px 4px 16px;
  font-size: 15px;
}
.search {
  background: var(--soft);
  border-radius: 9px;
  margin: 6px 12px 10px;
  padding: 0 10px;
  font-size: 13px;
}
.groups {
  overflow: auto;
  flex: 1;
  padding: 0 9px;
}
button:not(.q-btn) {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 9px;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  border-radius: 8px;
  font-size: 13px;
  padding: 9px 8px;
}
.category {
  font-weight: 550;
  color: var(--hint);
}
.item {
  padding-left: 18px;
  cursor: grab;
}
.item i {
  color: var(--accent);
  background: var(--tint);
  padding: 4px;
  border-radius: 6px;
}
.item .more {
  opacity: 0;
  background: none;
  padding: 0;
}
button:hover {
  background: var(--soft);
}
button:hover .more {
  opacity: 1;
}
footer {
  padding: 12px;
  text-align: center;
  color: var(--hint);
  font-size: 12px;
  border-top: 1px solid var(--stroke);
}
</style>
