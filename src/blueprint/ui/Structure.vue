<template>
  <div class="stack">
    <template v-if="n.kind === 'repeat'">
      <b>循环方式</b>
      <div class="switcher">
        <button
          v-for="(name, k) in modes"
          :key="k"
          :class="{ on: n.mode === k }"
          @click="mode(k)"
        >
          {{ name }}
        </button>
      </div>
      <Binding v-if="n.mode === 'count'" label="执行次数" v-model="n.count" />
      <template v-if="n.mode === 'array' || n.mode === 'object'"
        ><Binding
          :label="n.mode === 'array' ? '数据列表' : '数据对象'"
          v-model="n.source"
      /></template>
      <template v-if="n.mode === 'while'">
        <Rule :model-value="n.test" />
        <button v-if="n.unbounded" class="danger" @click="n.unbounded = false">
          旧条件循环没有上限 · 点击启用保护
        </button>
        <label v-else
          >最大次数<input type="number" min="1" v-model.number="n.limit"
        /></label>
      </template>
      <template v-if="n.mode === 'range'">
        <Binding label="起点" v-model="n.start" /><Binding
          :label="n.compare === '<' ? '终点（不含）' : '终点（含）'"
          v-model="n.end"
        /><Binding label="步长" v-model="n.step" />
      </template>
      <div class="info">
        在循环体内选择「引用」，即可取用{{
          n.mode === "object"
            ? "当前键和当前值"
            : n.mode === "array"
            ? "当前项和序号"
            : "当前序号"
        }}。
      </div>
    </template>
    <Binding v-if="n.kind === 'switch'" label="选择依据" v-model="n.input" />
    <section class="lane stack" v-for="(s, i) in n.sections" :key="s.id">
      <div class="line">
        <b>{{ s.label }}</b
        ><q-space /><button
          class="danger"
          v-if="canRemove(s)"
          @click="pending = i"
        >
          移除分支
        </button>
      </div>
      <Rule v-if="s.test" :model-value="s.test" />
      <Binding v-if="s.match" label="等于" v-model="s.match" />
      <label v-if="n.kind === 'switch'" class="line"
        ><input
          type="checkbox"
          v-model="s.fallthrough"
        />继续执行下一分支</label
      >
      <button class="jump" @click="$emit('enter', s)">
        编辑{{ s.label }} · {{ s.nodes.length }} 个节点
        <q-icon name="arrow_forward" />
      </button>
      <Binding
        v-if="n.output"
        :label="n.kind === 'repeat' ? '每轮收集' : '分支返回值'"
        :available="available(s)"
        v-model="s.yield"
      />
    </section>
    <button
      class="jump"
      v-if="['branch', 'switch'].includes(n.kind)"
      @click="add"
    >
      ＋ 添加分支
    </button>
    <button
      v-if="n.kind === 'branch' && n.sections.every((s) => s.test)"
      @click="n.sections.push(section('否则'))"
    >
      ＋ 添加否则
    </button>
    <button
      v-if="n.kind === 'switch' && n.sections.every((s) => s.match)"
      @click="n.sections.push(section('其他'))"
    >
      ＋ 添加默认分支
    </button>
    <q-dialog :model-value="pending !== null" @hide="pending = null"
      ><q-card class="q-pa-lg"
        >一并删除这个分支内的所有节点？<q-card-actions align="right"
          ><q-btn flat label="取消" v-close-popup /><q-btn
            color="negative"
            label="确认删除"
            @click="
              n.sections.splice(pending, 1);
              pending = null;
            " /></q-card-actions></q-card
    ></q-dialog>
  </div>
</template>
<script setup>
import { ref, inject, computed } from "vue";
import { literal, condition, section, results } from "../core/document";
import Binding from "./Binding.vue";
import Rule from "./Rule.vue";
const props = defineProps({ draft: Object });
const n = computed(() => props.draft);
defineEmits(["enter"]);
const pending = ref(null),
  upstream = inject("upstream");
const modes = computed(() => ({
  count: "次数",
  array: "列表",
  object: "对象",
  while: "条件",
  ...(props.draft.start ? { range: "区间" } : {}),
}));
function mode(k) {
  const n = props.draft;
  n.mode = k;
  n.unbounded = false;
  if (k === "object" || k === "array")
    n.source = literal(k === "array" ? [] : {});
  if (k === "while") n.test.left = literal(false);
}
function available(s) {
  const n = props.draft;
  const local =
    n.kind === "repeat"
      ? [n.index, ...(["array", "object"].includes(n.mode) ? [n.item] : [])]
      : s.role === "catch"
      ? [n.error]
      : [];
  return [
    ...upstream.value,
    ...local,
    ...s.nodes
      .filter((x) => !x.disabled && x.wait !== "callback")
      .flatMap((x) => results(x).map((p) => ({ ...p, owner: x.label }))),
  ];
}
function canRemove(s) {
  const n = props.draft;
  return n.kind === "branch"
    ? s.test
      ? n.sections.filter((x) => x.test).length > 1
      : true
    : n.kind === "switch" && n.sections.length > 1;
}
function add() {
  const n = props.draft,
    conditional = n.kind === "branch";
  const next = section(
    (conditional ? "条件 " : "选项 ") +
      (1 + n.sections.filter((s) => s.match || s.test).length)
  );
  if (conditional) next.test = condition();
  else next.match = literal("");
  const i = n.sections.findIndex((s) => !s.match && !s.test);
  n.sections.splice(i < 0 ? n.sections.length : i, 0, next);
}
</script>
<style scoped>
.lane {
  border: 1px solid var(--edge);
  padding: 12px;
  border-radius: 12px;
}
.info {
  font-size: 12px;
  color: var(--sub);
}
</style>
