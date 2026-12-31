<template>
  <aside class="palette" :class="{ popup }">
    <div class="line">
      <b>{{ popup ? "在此插入节点" : "添加节点" }}</b
      ><q-space /><button
        @click="$emit('close')"
        :aria-label="popup ? '关闭选择器' : '收起节点库'"
      >
        <q-icon :name="popup ? 'close' : 'first_page'" />
      </button>
    </div>
    <input
      aria-label="搜索节点"
      ref="box"
      v-model="query"
      type="search"
      @keydown="navigate"
      placeholder="搜名称、拼音或用途"
    />
    <div v-if="word" class="summary line">
      {{ matches.length }} 个匹配<q-space />↑↓ 选择　↵ 插入
    </div>
    <div ref="entries" class="entries">
      <section v-for="g in groups" :key="g.label">
        <div v-if="!word" class="category-row">
          <button
            class="category line"
            :class="{ 'platform-muted': unavailable(g.label) }"
            @click="open[g.label] = !open[g.label]"
          >
            <q-icon :name="g.icon || 'category'" size="16px" /> {{ g.label
            }}<q-space /><q-icon
              :name="open[g.label] ? 'expand_less' : 'expand_more'"
            />
          </button>
          <EnvironmentStatus v-if="category === g.label" target="all" />
        </div>
        <template v-if="word || open[g.label]">
          <template v-for="(a, i) in g.commands" :key="a.value">
            <small
              v-if="
                !word &&
                g.label === 'Mac自动化' &&
                a.section !== g.commands[i - 1]?.section
              "
              class="mac-section"
              >{{ a.section }}</small
            >
            <button
              class="op line"
              :class="{
                selected: word && active === i,
                'platform-muted': unavailable(a.value),
              }"
              :title="[a.label, a.description].filter(Boolean).join(' · ')"
              :draggable="!popup"
              @dragstart="
                $event.dataTransfer.setData(
                  'application/x-quickcommand-action',
                  a.value
                )
              "
              @click="$emit('insert', a.value)"
            >
              <q-icon
                :name="icons[a.value] || a.icon || g.icon"
                size="15px"
              /><span class="ellipsis"
                >{{ a.label
                }}<small v-if="word" class="ellipsis"
                  >{{ a.category
                  }}{{ a.parent !== a.label ? " · " + a.parent : "" }}</small
                ></span
              ><q-space /><q-icon name="add" class="plus" />
            </button>
          </template>
        </template>
      </section>
      <small v-if="!groups.length"
        >未找到操作，试试减少关键词或搜索「图片 裁剪」</small
      >
    </div>
  </aside>
</template>
<script setup>
import { categoryFor } from "js/composer/canvas/environment";
const category = categoryFor(window.processPlatform);
import EnvironmentStatus from "./EnvironmentStatus.vue";
import { searchEntries, searchEntriesByQuery } from "js/composer/search";
import { recent } from "js/composer/canvas/recent";
import { ref, computed, reactive, watch, nextTick } from "vue";
import {
  unavailable,
  operations,
  primitives,
  basicKinds as basic,
} from "js/composer/catalog";
const props = defineProps({
  popup: Boolean,
  targets: Array,
  loop: Boolean,
  match: Boolean,
});
const emit = defineEmits(["insert", "close"]);
const active = ref(0);
const entries = ref();
function navigate(event) {
  if (event.isComposing || !word.value) return;
  if (event.key === "Escape") {
    event.stopPropagation();
    event.preventDefault();
    query.value = "";
    return;
  }
  const items = matches.value;
  if (!items.length) return;
  if (event.key === "Enter") {
    event.preventDefault();
    emit("insert", items[active.value].value);
  } else if (["ArrowUp", "ArrowDown"].includes(event.key)) {
    event.preventDefault();
    active.value =
      (active.value + (event.key === "ArrowDown" ? 1 : -1) + items.length) %
      items.length;
    nextTick(() =>
      entries.value
        ?.querySelector(".selected")
        ?.scrollIntoView({ block: "nearest" })
    );
  }
}
const query = ref(""),
  box = ref(),
  open = reactive({ 最近使用: true, 基础: true, 逻辑: true, 调用子流程: true });
const icons = {
  "@log": "chat_bubble_outline",
  "@set": "data_object",
  "@return": "keyboard_return",
  "@code": "code",
  "@repeat": "repeat",
  "@guard": "shield",
  "@switch": "alt_route",
};
const categories = computed(() => {
  const sets = [
    {
      label: "基础",
      icon: "extension",
      commands: [
        ...primitives.filter((c) => basic.includes(c.value)),
        { value: "quickcomposer.invoke", label: "调用已有命令" },
      ],
    },
    {
      label: "逻辑",
      icon: "call_split",
      commands: primitives.filter(
        (c) =>
          !basic.includes(c.value) &&
          (c.value !== "@break" || props.loop || props.match) &&
          (c.value !== "@continue" || props.loop)
      ),
    },
    {
      label: "调用子流程",
      icon: "functions",
      commands: props.targets.map((f) => ({
        label: f.label,
        value: "#" + f.id,
      })),
    },
    ...operations,
  ];
  return sets
    .map((g) => ({
      ...g,
      commands: g.commands.filter(
        (a) => g.label === "基础" || a.value !== "quickcomposer.invoke"
      ),
    }))
    .filter((g) => g.commands.length);
});
const word = computed(() => query.value.trim());
const index = computed(() => searchEntries(categories.value));
const matches = computed(() =>
  searchEntriesByQuery(index.value, word.value, window.pinyinMatch)
);
watch(matches, () => {
  active.value = 0;
  if (entries.value) entries.value.scrollTop = 0;
});
const groups = computed(() => {
  if (word.value)
    return matches.value.length
      ? [{ label: "搜索结果", commands: matches.value }]
      : [];
  const commands = recent.value
    .map((id) => index.value.get(id))
    .filter(Boolean);
  if (!commands.length) return categories.value;
  return [
    { label: "最近使用", icon: "history", commands },
    ...categories.value,
  ];
});
defineExpose({
  focus() {
    query.value = "";
    box.value.focus();
  },
});
</script>
<style scoped>
.palette {
  background: var(--paper);
  border-right: 1px solid var(--edge);
  width: 214px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 10px 12px 0;
}
.palette.popup {
  width: 286px;
  height: min(346px, 65vh);
  border: none;
  padding: 6px 8px 0;
}
.popup .op {
  cursor: pointer;
}
.popup .plus {
  opacity: 0.55;
}
.entries {
  overflow: auto;
  flex: 1;
  padding-bottom: 20px;
}
.mac-section {
  display: block;
  margin: 9px 0 3px 14px;
  color: var(--muted);
  font-size: 11px;
}
.category-row {
  display: flex;
  align-items: center;
  padding-top: 9px;
}
.category-row .environment-icon {
  flex: none;
  padding: 5px;
}
.palette button.category,
.palette button.op {
  width: 100%;
  font-size: 13px;
  text-align: left;
}
.palette button.category {
  font-size: 12px;
  color: var(--sub);
  font-weight: 550;
  flex: 1;
  min-width: 0;
}
.op i:first-child {
  color: var(--blue);
  background: var(--wash);
  padding: 4px;
  border-radius: 7px;
}
.plus {
  opacity: 0;
}
.summary,
.op small {
  color: var(--sub);
  font-size: 11px;
}
.op small {
  display: block;
}
.palette button.op.selected {
  background: var(--wash);
  color: var(--blue);
}
.op.selected .plus,
.op:hover .plus {
  opacity: 1;
}
</style>
