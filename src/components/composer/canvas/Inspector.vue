<template>
  <div ref="dock" class="assistant-dock" v-show="tab === '输入'" />
  <aside class="config">
    <header class="line">
      <NodeName :n="n" @rename="n.label = $event" />
      <Actions :n="n" @action="$emit('action', $event)" />
      <button aria-label="关闭设置" @click="$emit('close')">
        <q-icon name="close" />
      </button>
    </header>
    <small class="category-path">{{ categoryPath(n) }}</small>
    <div class="line note-row">
      <textarea
        rows="1"
        class="note"
        aria-label="节点说明"
        placeholder="添加说明…"
        v-model="n.note"
      />
      <div
        ref="assistantTools"
        v-show="tab === '输入'"
        class="assistant-tools"
      ></div>
    </div>
    <div v-if="tabs.length > 1" class="switcher">
      <button
        v-for="name in tabs"
        :key="name"
        :class="{ on: name === tab }"
        @click="tab = name"
      >
        <q-icon
          :name="
            name === '调试' ? 'timeline' : name === '输入' ? 'input' : 'output'
          "
        />
        {{ name }}
      </button>
    </div>
    <main>
      <EnvironmentStatus :target="n" />
      <div v-show="tab === '输入'" class="stack">
        <Structure
          v-if="n.sections"
          :draft="n"
          @enter="$emit('enter', $event)"
        />
        <LocateAI v-else-if="n.op === 'quickcommand.locateAI'" :draft="n" />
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
        <template v-else-if="n.kind === 'code'">
          <Binding v-if="n.input" label="输入值" v-model="n.input" />
          <small v-if="n.input"
            >用 <code>input</code> 读取输入，用
            <code>return</code> 将结果传给下一步。支持 await。</small
          >
          <template v-else>
            <small>内联脚本与流程共享变量，return 会结束当前流程。</small>
            <button
              class="jump"
              @click="
                n.input = literal('');
                enable();
              "
            >
              改为独立函数，使用输入和输出
            </button>
          </template>
          <ScriptField v-model="n.script" />
        </template>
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
          <label v-if="locals.some((p) => !p.password) && n.wait !== 'callback'"
            >同步写入流程变量
            <Picker
              label="同步写入流程变量"
              v-model="n.writeTo"
              :options="[
                { value: undefined, label: '仅作为节点输出' },
                ...locals
                  .filter((p) => !p.password)
                  .map((p) => ({ label: p.label, value: p.id })),
              ]"
              icon="data_object"
            />
          </label>
          <label
            ><span class="line"
              ><q-icon :name="outputIcon(n)" />输出名称<code>{{
                n.output.symbol
              }}</code></span
            ><input v-model="n.output.label" placeholder="用于下游选择"
          /></label>
          <small>下游可通过「引用」选择此结果。</small>
          <small v-if="n.sections"
            >{{
              n.kind === "repeat"
                ? "每轮的值会收集到列表。"
                : "只有实际执行的分支会提供返回值。"
            }}在输入页选择返回内容。</small
          >
          <template v-else>
            <div v-for="(f, i) in n.fields" :key="f.id" class="line">
              <q-icon name="account_tree" /><input
                placeholder="字段路径，例如 data.id"
                v-model="f.path"
              /><input placeholder="名称" v-model="f.label" /><button
                @click="n.fields.splice(i, 1)"
              >
                <q-icon name="delete_outline" /> 移除
              </button>
            </div>
            <button class="jump" @click="addField">
              <q-icon name="add" /> 提取字段
            </button>
          </template>
        </template>
        <button v-else class="jump" @click="enable">
          <q-icon :name="outputIcon(n)" />
          {{ n.kind === "repeat" ? "汇总每轮结果" : "添加输出" }}
        </button>
        <template v-if="n.wait">
          <label
            >运行方式<Picker
              label="运行方式"
              icon="schedule"
              v-model="n.wait"
              :options="[
                { value: 'await', label: '等待结果' },
                { value: 'callback', label: '后台执行' },
              ]"
          /></label>
          <label v-if="n.wait === 'callback'"
            >完成时调用<Picker
              label="完成时调用"
              icon="functions"
              v-model="n.callback"
              :options="
                flows.slice(1).map((f) => ({ label: f.label, value: f.name }))
              "
          /></label>
        </template>
      </div>
      <Trace v-if="tab === '调试'" :n="n" />
    </main>
    <footer>
      <button class="primary" @click="$emit('append')">
        <q-icon name="add" /> 添加下一步
      </button>
    </footer>
  </aside>
</template>
<script setup>
import EnvironmentStatus from "./EnvironmentStatus.vue";
import { categoryPath } from "js/composer/catalog";
import { outputIcon } from "js/composer/canvas/nodePreview";
import Picker from "./Picker.vue";
import ScriptField from "./ScriptField.vue";
import NodeName from "./NodeName.vue";
import Actions from "./Actions.vue";
import Trace from "./Trace.vue";
import { ref, computed, inject, watch, provide } from "vue";
import { port, literal } from "js/composer/core/document";
import { lookup } from "js/composer/catalog";
import LocateAI from "./LocateAI.vue";
import Structure from "./Structure.vue";
import Operation from "./Operation.vue";
import Binding from "./Binding.vue";
const props = defineProps({ draft: Object, flows: Array, locals: Array });
const n = computed(() => props.draft);
const dock = ref(null),
  assistantTools = ref(null);
provide("composerAssistant", {
  target: dock,
  tools: assistantTools,
  sessionKey: "composer:" + props.draft.id,
});

defineEmits(["action", "close", "append", "enter"]);
const tab = ref("输入");
const target = computed(() =>
  props.flows.find((f) => f.id === props.draft.target)
);
const { records, focus } = inject("trace");
watch(
  () => focus.value,
  (id) => {
    if (id === n.value.id) {
      tab.value = "调试";
      focus.value = "";
    }
  },
  { immediate: true }
);
watch(
  () => records.has(n.value.id),
  (has) => {
    if (!has && tab.value === "调试") tab.value = "输入";
  }
);
const tabs = computed(() =>
  records.has(n.value.id) ? [...normal.value, "调试"] : normal.value
);
const normal = computed(() =>
  (n.value.kind === "code" && !n.value.input) ||
  ["log", "break", "continue", "return"].includes(props.draft.kind) ||
  lookup(props.draft.definition || props.draft.op)?.neverHasOutput
    ? ["输入"]
    : ["输入", "输出"]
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
.assistant-dock {
  position: absolute;
  inset: 0 var(--config-width) 0 0;
  z-index: 10;
  pointer-events: none;
  display: flex;
  justify-content: flex-end;
}
.assistant-dock :deep(.assistant-pane) {
  pointer-events: auto;
  background: var(--base);
  box-shadow: -6px 0 22px #15344314;
}
.config {
  width: var(--config-width);
  display: flex;
  flex-direction: column;
  padding: 0 16px;
  background: var(--paper);
  border-left: 1px solid var(--edge);
}
.note-row {
  margin-bottom: 12px;
}
.assistant-tools {
  flex: none;
}
textarea.note {
  field-sizing: content;
  max-height: 6em;
  resize: none;
  flex: 1;
  min-width: 0;
  background: none;
  border: none;
  padding: 4px 0;
  color: var(--sub);
}
header {
  min-height: 48px;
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
