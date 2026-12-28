<template>
  <div class="studio root">
    <slot name="header" />
    <div
      v-if="!dismissed && ($q.screen.width < 1050 || $q.screen.height < 620)"
      class="notice"
    >
      建议分离窗口后最大化使用画布
      <q-btn dense flat size="sm" label="知道了" @click="dismissed = true" />
    </div>
    <div class="toolbar row items-center no-wrap">
      <q-btn
        v-if="visible('close')"
        flat
        dense
        icon="close"
        aria-label="退出"
        @click="$emit('action', 'close')"
      />
      <q-btn
        flat
        dense
        icon="view_sidebar"
        aria-label="切换节点库"
        @click="showLibrary = !showLibrary"
      />
      <div class="flows row no-wrap col">
        <button
          :class="{ active: active === 'main' }"
          @click="switchTo('main')"
          @dblclick="manager = true"
        >
          <q-icon name="account_tree" /> 主流程
        </button>
        <draggable
          :model-value="flows.slice(1)"
          @update:model-value="sortFlows"
          item-key="id"
          class="row no-wrap"
        >
          <template #item="{ element: f }"
            ><button
              :class="{ active: active === f.id }"
              @click="switchTo(f.id)"
              @dblclick="manager = true"
            >
              {{ f.label }}
            </button></template
          >
        </draggable>
        <q-btn dense flat icon="add" aria-label="新建子流程" @click="addFlow"
          ><q-tooltip>新建子流程</q-tooltip></q-btn
        >
      </div>
      <q-btn
        flat
        dense
        icon="undo"
        :disable="!history.length"
        aria-label="撤销结构更改"
        @click="undo"
        ><q-tooltip>撤销节点或流程操作</q-tooltip></q-btn
      >
      <q-separator vertical inset />
      <RecorderDialog :flow="flow" @append="append" />
      <SourceDialog :flows="flows" @replace="replace" />
      <q-btn
        flat
        dense
        v-if="visible('manager')"
        icon="tune"
        label="流程管理"
        @click="manager = true"
      />
      <q-btn dense flat icon="more_horiz" aria-label="更多操作"
        ><q-menu
          ><q-list dense>
            <q-item
              v-if="visible('expand')"
              clickable
              v-close-popup
              @click="collapse(true)"
              ><q-item-section>折叠所有分支</q-item-section></q-item
            >
            <q-item
              v-if="visible('expand')"
              clickable
              v-close-popup
              @click="collapse(false)"
              ><q-item-section>展开所有分支</q-item-section></q-item
            >
            <q-item clickable v-close-popup @click="help = true"
              ><q-item-section>编排帮助</q-item-section></q-item
            >
            <q-item v-if="dev" clickable v-close-popup @click="$q.dark.toggle()"
              ><q-item-section>切换主题</q-item-section></q-item
            >
            <q-item
              v-if="visible('clear')"
              clickable
              v-close-popup
              class="text-negative"
              @click="clear = true"
              ><q-item-section>清空所有流程</q-item-section></q-item
            >
          </q-list></q-menu
        ></q-btn
      >
      <q-btn
        dense
        flat
        label="保存"
        v-if="visible('save')"
        @click="send('save')"
      />
      <q-btn
        dense
        flat
        label="插入脚本"
        v-if="visible('apply')"
        @click="$emit('action', 'apply', generateFlowsCode(flows))"
      />
      <q-btn
        dense
        unelevated
        color="primary"
        icon="play_arrow"
        label="运行"
        v-if="visible('run')"
        @click="send('run')"
      />
    </div>
    <div class="row no-wrap col" style="min-height: 0">
      <Library
        ref="library"
        :targets="targets"
        v-show="showLibrary"
        @close="showLibrary = false"
        @insert="insert"
      />
      <Workspace
        ref="board"
        :key="active"
        :steps="current.steps"
        :commands="flow.commands"
        :selected="selected"
        @select="select"
        @add="add"
        @remove="requestRemove"
        @connect="connect"
        @arrange="arrange()"
        @drop="insert"
        @position="positions"
        @example="example"
      />
      <Inspector
        v-if="selection"
        :key="selected"
        :selection="selection"
        :index="index"
        @close="select(null)"
        @remove="requestRemove"
        @add="add"
        @test="test"
        @branch="branch"
        @op="op"
        @output="output"
      />
    </div>
    <FlowSettings
      v-if="manager"
      :flow="flow"
      :flows="flows"
      :globals="globals"
      @close="closeSettings(false)"
      @commit="closeSettings(true)"
      @select="switchTo"
      @add="addFlow"
      @delete="deleteFlow"
      @update="updateSettings"
    />
    <q-dialog :model-value="!!pending" @hide="pending = null">
      <q-card class="q-pa-lg"
        ><b>{{
          selection?.arm ? "删除此分支及其内部节点？" : "删除整个控制结构？"
        }}</b>
        <q-card-actions align="right"
          ><q-btn flat label="取消" v-close-popup /><q-btn
            v-if="!selection?.arm"
            flat
            label="只移除结构，保留内部步骤"
            @click="erase(true)" /><q-btn
            color="negative"
            label="确认删除"
            @click="erase()" /></q-card-actions
      ></q-card>
    </q-dialog>
    <q-dialog v-model="clear"
      ><q-card class="q-pa-lg"
        ><b>清空所有流程？</b
        ><q-card-actions
          ><q-btn flat label="取消" v-close-popup /><q-btn
            flat
            color="negative"
            label="清空"
            v-close-popup
            @click="replace([])" /></q-card-actions></q-card
    ></q-dialog>
    <q-dialog v-model="help"
      ><q-card class="q-pa-lg"
        ><h6 class="q-my-sm">搭建第一个流程</h6>
        <p>
          点击节点右侧的 ＋
          再选择操作。拖动节点改变位置，从右侧端口连到目标节点可调整执行顺序。
        </p>
        <p>
          选择条件分支后添加操作，选择结束节点后继续主线。点击节点的删除按钮或按
          Delete 移除节点。
        </p>
        <p>在「输出」中命名结果，后续节点点击输入框旁的变量按钮即可引用。</p>
        <q-btn flat label="完整教程" @click="tutorial" /><q-btn
          flat
          color="primary"
          label="知道了"
          v-close-popup /></q-card
    ></q-dialog>
  </div>
</template>
<script setup>
import { ref } from "vue";
import draggable from "vuedraggable";
import { generateFlowsCode } from "js/composer/generateCode";
import Library from "./studio/Library.vue";
import FlowSettings from "./studio/FlowSettings.vue";
import Workspace from "./studio/Workspace.vue";
import Inspector from "./studio/Inspector.vue";
import RecorderDialog from "./canvas/RecorderDialog.vue";
import SourceDialog from "./canvas/SourceDialog.vue";
import { useStudio } from "./studio/useStudio";
import "./studio/theme.css";
const props = defineProps({
  modelValue: { type: Object, required: true },
  disabledControlButtons: { type: Array, default: () => [] },
});
const emit = defineEmits(["action", "update:modelValue"]);
const {
  flows,
  current,
  flow,
  active,
  selected,
  selection,
  index,
  board,
  library,
  manager,
  showLibrary,
  pending,
  history,
  globals,
  undo,
  switchTo,
  replace,
  addFlow,
  deleteFlow,
  select,
  add,
  insert,
  append,
  example,
  connect,
  arrange,
  requestRemove,
  erase,
  branch,
  output,
  test,
  op,
  positions,
  collapse,
  remember,
  targets,
  closeSettings,
  sortFlows,
} = useStudio(props, emit);
const dismissed = ref(false),
  clear = ref(false),
  help = ref(false),
  dev = window.utools?.isDev?.();
const visible = (k) => !props.disabledControlButtons.includes(k);
function send(action) {
  emit("action", action, { ...props.modelValue, flows: flows.value });
}
function updateSettings(data) {
  remember();
  Object.assign(current.value, data);
}
function tutorial() {
  window.showUb.help("#TMtYg");
}
</script>
<style scoped>
.root {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--sheet);
}
.notice {
  padding: 3px;
  background: var(--tint);
  text-align: center;
  color: var(--accent);
  font-size: 12px;
}
.toolbar {
  height: 54px;
  gap: 7px;
  padding: 0 14px;
  border-block: 1px solid var(--stroke);
}
.flows {
  overflow: auto;
  align-items: center;
  gap: 4px;
  scrollbar-width: thin;
}
.flows button {
  white-space: nowrap;
  padding: 8px 14px;
}
.flows button.active {
  background: var(--tint);
  color: var(--accent);
  font-weight: 600;
}
</style>
