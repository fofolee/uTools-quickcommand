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
      @keydown.enter.prevent="firstMatch"
      placeholder="搜索操作或拼音"
    />
    <div class="entries">
      <section v-for="g in groups" :key="g.label">
        <button class="category line" @click="open[g.label] = !open[g.label]">
          <q-icon :name="g.icon || 'category'" size="16px" /> {{ g.label
          }}<q-space /><q-icon
            :name="open[g.label] || query ? 'expand_less' : 'expand_more'"
          />
        </button>
        <template v-if="query || open[g.label]">
          <button
            class="op line"
            v-for="a in g.commands"
            :key="a.value"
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
            /><span class="ellipsis">{{ a.label }}</span
            ><q-space /><q-icon name="add" class="plus" />
          </button>
        </template>
      </section>
      <small v-if="!groups.length">未找到匹配操作</small>
    </div>
  </aside>
</template>
<script setup>
import { ref, computed, reactive } from "vue";
import { operations, primitives } from "js/composer/catalog";
const props = defineProps({
  popup: Boolean,
  targets: Array,
  loop: Boolean,
  match: Boolean,
});
const emit = defineEmits(["insert", "close"]);
function firstMatch(event) {
  const first = groups.value[0]?.commands[0];
  if (!event.isComposing && query.value.trim() && first)
    emit("insert", first.value);
}
const query = ref(""),
  box = ref(),
  open = reactive({ 基础: true, 逻辑: true, 调用子流程: true });
const icons = {
  "@log": "chat_bubble_outline",
  "@set": "data_object",
  "@return": "keyboard_return",
  "@code": "code",
  "@repeat": "repeat",
  "@guard": "shield",
  "@switch": "alt_route",
};
const groups = computed(() => {
  const basic = ["@set", "@log", "@return", "@code"];
  const word = query.value.trim().toLowerCase();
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
      commands: g.commands.flatMap((a) => {
        if (g.label !== "基础" && a.value === "quickcomposer.invoke") return [];
        if (!word) return [a];
        const match = (x) =>
          x.label?.toLowerCase().includes(word) ||
          x.keywords?.toLowerCase().includes(word) ||
          x.value.toLowerCase().includes(word) ||
          window.pinyinMatch?.match(x.label, word);
        if (a.label?.toLowerCase() === word) return [a];
        const exact = a.component
          ? null
          : a.subCommands?.find((s) => s.label?.toLowerCase() === word);
        if (exact) return [{ ...exact, icon: exact.icon || a.icon }];
        if (match(a)) return [a];
        if (a.presets)
          return a.presets
            .map((p) => ({ ...p, value: a.value + "::" + p.key }))
            .filter(match);
        return a.component
          ? []
          : (a.subCommands || [])
              .filter(match)
              .map((s) => ({ ...s, icon: s.icon || a.icon }));
      }),
    }))
    .filter((g) => g.commands.length);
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
  padding-top: 13px;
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
.op:hover .plus {
  opacity: 1;
}
</style>
