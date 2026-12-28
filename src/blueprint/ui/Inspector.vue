<template>
  <aside class="config">
    <header class="line">
      <b class="ellipsis">{{ n.label }}</b
      ><q-space /><button class="danger" @click="$emit('remove')">删除</button
      ><button aria-label="关闭设置" @click="$emit('close')">
        <q-icon name="close" />
      </button>
    </header>
    <div class="switcher">
      <button
        v-for="name in tabs"
        :key="name"
        :class="{ on: name === tab }"
        @click="tab = name"
      >
        {{ name }}
      </button>
    </div>
    <main>
      <div v-show="tab === '输入'" class="stack">
        <Structure
          v-if="n.sections"
          :draft="n"
          @enter="$emit('enter', $event)"
        />
        <Operation
          v-else-if="['extension', 'task'].includes(n.kind)"
          :draft="n"
        />
        <template v-else-if="n.kind === 'call'">
          <b>{{ target?.label || "找不到子流程" }}</b>
          <Binding
            v-for="p in target?.params"
            :key="p.id"
            :label="p.label"
            :model-value="n.bindings?.[p.id] || literal('')"
            @update:model-value="bind(p.id, $event)"
          />
          <small>子流程通过「返回结果」交回数据。</small>
        </template>
        <label v-else-if="n.kind === 'code'"
          >脚本<textarea rows="12" spellcheck="false" v-model="n.script" />
        </label>
        <small v-else-if="n.kind === 'break' || n.kind === 'continue'"
          >执行到此节点后结束当前轮次。</small
        >
        <template v-else-if="n.kind === 'return'">
          <div class="switcher">
            <button :class="{ on: !n.input }" @click="n.input = null">
              仅结束流程
            </button>
            <button :class="{ on: !!n.input }" @click="n.input ||= literal('')">
              返回值
            </button>
          </div>
          <Binding v-if="n.input" label="返回值" v-model="n.input" />
        </template>
        <Binding
          v-else
          :label="n.kind === 'log' ? '消息内容' : '变量值'"
          v-model="n.input"
        />
      </div>
      <div v-if="tab === '输出'" class="stack">
        <template v-if="n.output">
          <label v-if="locals.length && n.wait !== 'callback'"
            >同步写入流程变量
            <select v-model="n.writeTo">
              <option :value="undefined">仅作为节点输出</option>
              <option v-for="p in locals" :key="p.id" :value="p.id">
                {{ p.label }}
              </option>
            </select>
          </label>
          <label
            >输出名称<input v-model="n.output.label" placeholder="用于下游选择"
          /></label>
          <small
            >下游节点将输入类型设为「引用」即可使用。修改显示名称会同步更新引用。</small
          >
          <small v-if="n.sections"
            >{{
              n.kind === "repeat"
                ? "每轮的值会收集到列表。"
                : "只有实际执行的分支会提供返回值。"
            }}在输入页选择返回内容。</small
          >
          <template v-else>
            <div v-for="(f, i) in n.fields" :key="f.id" class="line">
              <input
                placeholder="字段路径，例如 data.id"
                v-model="f.path"
              /><input placeholder="名称" v-model="f.label" /><button
                @click="n.fields.splice(i, 1)"
              >
                移除
              </button>
            </div>
            <button class="jump" @click="addField">＋ 提取字段</button>
          </template>
          <small
            >在手写表达式中使用 <code>{{ n.output.symbol }}</code></small
          >
        </template>
        <button v-else class="jump" @click="enable">
          {{ n.kind === "repeat" ? "汇总每轮结果" : "添加输出" }}
        </button>
        <template v-if="n.wait">
          <label
            >运行方式<select v-model="n.wait">
              <option value="await">等待结果</option>
              <option value="callback">后台执行</option>
            </select></label
          >
          <label v-if="n.wait === 'callback'"
            >完成时调用<select v-model="n.callback">
              <option v-for="f in flows.slice(1)" :key="f.id" :value="f.name">
                {{ f.label }}
              </option>
            </select></label
          >
        </template>
      </div>
      <div v-if="tab === '更多'" class="stack">
        <label>节点名称<input v-model="n.label" /></label
        ><label>说明<textarea rows="3" v-model="n.note" /></label>
        <button class="jump" @click="n.disabled = !n.disabled">
          {{ n.disabled ? "启用" : "停用" }}节点
        </button>
        <button class="jump" @click="$emit('copy')">复制节点</button>
        <button class="jump" @click="$emit('first')">移至开头</button>
        <button v-if="n.output" class="jump" @click="$emit('print')">
          在下一步显示输出
        </button>
        <button v-if="!n.sections" class="jump" @click="$emit('test')">
          单独测试节点
        </button>
      </div>
    </main>
    <footer>
      <button class="primary" @click="$emit('append')">
        ＋ 在下方添加下一步
      </button>
    </footer>
  </aside>
</template>
<script setup>
import { ref, computed } from "vue";
import { port, literal } from "../core/document";
import { lookup } from "../catalog";
import Structure from "./Structure.vue";
import Operation from "./Operation.vue";
import Binding from "./Binding.vue";
const props = defineProps({ draft: Object, flows: Array, locals: Array });
const n = computed(() => props.draft);

defineEmits([
  "remove",
  "append",
  "enter",
  "copy",
  "close",
  "first",
  "print",
  "test",
]);
const tab = ref("输入");
const target = computed(() =>
  props.flows.find((f) => f.id === props.draft.target)
);
const tabs = computed(() =>
  ["log", "code", "break", "continue", "return"].includes(props.draft.kind) ||
  lookup(props.draft.definition || props.draft.op)?.neverHasOutput
    ? ["输入", "更多"]
    : ["输入", "输出", "更多"]
);
function bind(id, v) {
  const n = props.draft;
  n.bindings = { ...n.bindings, [id]: v };
}
function enable() {
  const n = props.draft;
  n.output = port(n.kind === "repeat" ? "汇总结果" : "结果");
  for (const s of n.sections || []) s.yield = literal("");
  if (n.sections) tab.value = "输入";
}
function addField() {
  const n = props.draft;
  n.fields ||= [];
  n.fields.push({ ...port("字段 " + (n.fields.length + 1)), path: "" });
}
</script>
<style scoped>
.config {
  width: clamp(350px, 30vw, 458px);
  display: flex;
  flex-direction: column;
  padding: 0 16px;
  background: var(--paper);
  border-left: 1px solid var(--edge);
}
header {
  height: 60px;
  font-size: 16px;
}
main {
  flex: 1;
  overflow: auto;
  padding: 16px 3px;
}
footer {
  border-top: 1px solid var(--edge);
  padding: 12px 0;
}
footer button {
  width: 100%;
}
</style>
