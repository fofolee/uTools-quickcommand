<template>
  <aside class="inspector">
    <header class="row items-center no-wrap">
      <strong class="col ellipsis">{{ a.label || a.value }}</strong>
      <q-btn
        flat
        dense
        color="negative"
        icon="delete_outline"
        label="删除"
        v-if="!selection.join"
        @click="$emit('remove', a.id)"
      />
      <q-btn
        dense
        flat
        icon="close"
        aria-label="关闭设置"
        @click="$emit('close')"
      />
    </header>
    <div class="segments">
      <button
        v-for="name in tabs"
        :key="name"
        :class="{ active: name === tab }"
        @click="tab = name"
      >
        {{ name }}
      </button>
    </div>
    <main>
      <div v-show="tab === '设置'" class="column q-gutter-sm">
        <span class="muted" v-if="a.description">{{ a.description }}</span>
        <template v-if="a.isControlFlow">
          <b>{{ sub?.label }}</b>
          <Condition
            v-if="sub?.config?.[0]?.name === 'condition'"
            :model-value="a.argvs?.condition"
            @update:model-value="set('condition', $event)"
          />
          <template v-else
            ><q-input
              v-for="c in sub?.config"
              :key="c.name"
              :label="c.label"
              filled
              dense
              :model-value="a.argvs?.[c.name]"
              @update:model-value="set(c.name, $event)"
            >
              <template #append
                ><VariableList
                  :show-function-list="true"
                  @emit-value="(_, v) => set(c.name, v)"
              /></template> </q-input
          ></template>
          <span class="muted">{{ guide }}</span>
          <div class="row q-gutter-xs" v-if="block.arms && !selection.join">
            <q-btn
              v-for="b in branches"
              :key="b.value"
              dense
              flat
              icon="add"
              color="primary"
              :label="b.label"
              @click="$emit('branch', b.value)"
            />
          </div>
        </template>
        <template v-else-if="a.call">
          <b>传入参数</b>
          <span class="muted" v-if="!a.call.params.length">此流程无需参数</span>
          <VariableInput
            v-for="(name, i) in a.call.params"
            :key="name"
            :label="name"
            :model-value="a.call.inputs[i]"
            @update:model-value="argument(i, $event)"
          />
          <span class="muted"
            >在子流程中添加「函数返回」，即可在这里配置输出。</span
          >
        </template>
        <component
          v-else-if="editor"
          :is="editor"
          :model-value="a"
          v-bind="a.componentProps || {}"
          @update:model-value="update"
        />
        <span v-else class="muted"
          >此旧节点保留原脚本，可在代码视图中修改。</span
        >
        <q-input
          filled
          dense
          label="节点备注"
          v-model="a.userComments"
          placeholder="在画布卡片上显示"
        />
        <div
          v-if="!a.isControlFlow && !a.neverHasOutput"
          class="output-link"
          @click="tab = '输出'"
        >
          <q-icon name="output" />
          {{ names(a.outputVariable).join("、") || "设置输出变量" }}
          <q-icon name="chevron_right" />
        </div>
      </div>
      <Outputs v-if="tab === '输出'" :action="a" @apply="apply" />
      <pre v-if="tab === '代码'">{{ a.code || "请先填写参数" }}</pre>
    </main>
    <footer class="row items-center">
      <q-btn
        flat
        dense
        color="primary"
        icon="add"
        label="添加下一步"
        @click="$emit('add', a.id)"
      />
      <q-space />
      <q-btn
        flat
        dense
        v-if="!a.isControlFlow"
        icon="play_arrow"
        label="测试节点"
        @click="$emit('test')"
      />
      <q-btn
        flat
        dense
        icon="more_horiz"
        aria-label="节点操作"
        v-if="
          !selection.arm &&
          !selection.join &&
          !['break', 'continue'].includes(a.commandType)
        "
      >
        <q-menu
          ><q-list dense>
            <q-item
              v-for="op in operations"
              :key="op[0]"
              clickable
              v-close-popup
              @click="$emit('op', op[0])"
              ><q-item-section>{{ op[1] }}</q-item-section></q-item
            >
          </q-list></q-menu
        >
      </q-btn>
    </footer>
  </aside>
</template>
<script setup>
import { bindCall } from "js/composer/workflow/calls";
import VariableInput from "../common/VariableInput.vue";
import { computed, ref, provide, inject } from "vue";
import * as editors from "js/composer/cardComponents";
import { findCommandByValue } from "js/composer/composerConfig";
import { names } from "js/composer/workflow/variables";
import { controlCode } from "js/composer/controlSyntax";
import MultiParams from "../MultiParams.vue";
import Condition from "./Condition.vue";
import Outputs from "./Outputs.vue";
import VariableList from "../common/varinput/VariableList.vue";
const props = defineProps({ selection: Object, index: Number });
const emit = defineEmits([
  "close",
  "remove",
  "op",
  "output",
  "test",
  "branch",
  "add",
]);
provide(
  "commandIndex",
  computed(() => props.index)
);
const tab = ref("设置"),
  a = computed(() => props.selection.action),
  block = computed(() => props.selection.block);
const editor = computed(() =>
  a.value.component
    ? editors[a.value.component]
    : findCommandByValue(a.value.value)
    ? MultiParams
    : null
);
const tabs = computed(() =>
  a.value.isControlFlow || a.value.neverHasOutput
    ? ["设置", "代码"]
    : ["设置", "输出", "代码"]
);
const sub = computed(() =>
  a.value.subCommands?.find((s) => s.value === a.value.commandType)
);
const branches = computed(() =>
  block.value.action.subCommands
    .slice(1, -1)
    .filter(
      (b) =>
        !["else", "finally", "catch", "default"].includes(b.value) ||
        !block.value.arms.some((arm) => arm.marker?.commandType === b.value)
    )
);
const guide = computed(() =>
  props.selection.join
    ? "在此添加节点，将在整个结构结束后执行。"
    : a.value.value === "switch"
    ? "点击匹配分支添加步骤。加入中断可避免继续执行下一个分支。"
    : a.value.value === "while"
    ? "每次循环前判断条件，请确保循环可以退出。"
    : "在此添加节点会放入当前分支。选择结束节点可在整个结构后继续。"
);
const operations = computed(() => [
  ["copy", "复制节点"],
  ["first", "移到开头"],
  ["toggle", a.value.disabled ? "启用" : "禁用"],
  ...(block.value.arms
    ? [["collapse", a.value.isCollapsed ? "展开内部步骤" : "折叠内部步骤"]]
    : a.value.neverHasOutput || a.value.asyncMode === "then"
    ? []
    : [["print", "打印输出"]]),
]);
const getFlows = inject("getCurrentFunctions");
function argument(i, value) {
  const inputs = a.value.call.inputs.slice();
  inputs[i] = value;
  const flow = getFlows().find((f) => f.id === a.value.call.id);
  if (flow) bindCall(a.value, flow, inputs);
}
function update(value) {
  if (value?.id === a.value.id) Object.assign(a.value, value);
}
function set(key, value) {
  a.value.argvs = { ...a.value.argvs, [key]: value };
  a.value.code = controlCode(sub.value.codeTemplate, a.value.argvs);
}
function apply(data) {
  emit("output", data);
  tab.value = "设置";
}
</script>
<style scoped>
.inspector {
  display: flex;
  flex-direction: column;
  width: clamp(365px, 32vw, 480px);
  background: var(--sheet);
  border-left: 1px solid var(--stroke);
  padding: 0 16px;
}
header,
footer {
  gap: 6px;
  padding: 14px 0;
}
header strong {
  font-size: 16px;
}
main {
  overflow: auto;
  flex: 1;
  padding: 16px 4px 16px 0;
}
footer {
  border-top: 1px solid var(--stroke);
}
.output-link {
  background: var(--tint);
  border-radius: 9px;
  padding: 10px;
  color: var(--accent);
  cursor: pointer;
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: var(--soft);
  padding: 14px;
  border-radius: 10px;
}
</style>
