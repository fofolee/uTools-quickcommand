<template>
  <div
    class="composer-canvas editor"
    :class="{ themed: !!$root.activeTheme }"
    :style="{
      '--accent': $root.activeTheme?.accent || $root.accentColor,
      backgroundImage: themeBackground(
        $root.activeTheme,
        $q.dark.isActive,
        $root.useHostAcrylic
      ),
    }"
  >
    <slot name="header" :running="isRunning" />
    <div v-if="warning" class="notice danger" role="alert">{{ warning }}</div>
    <CompactCanvas v-if="compact" />
    <template v-else>
      <div class="top line">
        <button
          v-if="visible('close')"
          aria-label="退出"
          @click="$emit('action', 'close')"
        >
          <q-icon name="close" />
        </button>
        <button aria-label="切换节点库" @click="opened = !opened">
          <q-icon name="view_sidebar" />
        </button>
        <div class="tabs line col">
          <button
            v-for="f in flows"
            :key="f.id"
            :class="{ on: f.id === part, executing: running?.flow === f.id }"
            :aria-busy="running?.flow === f.id"
            @click="focus(f.id)"
            @dblclick="manager = 'edit'"
          >
            <q-spinner v-if="running?.flow === f.id" size="14px"
              ><q-tooltip :delay="500">执行中</q-tooltip></q-spinner
            >
            <q-icon
              v-else
              :name="f.id === 'main' ? 'account_tree' : 'functions'"
            />
            {{ f.label }}
          </button>
          <button aria-label="新建子流程" @click="manager = 'add'">
            <q-icon name="add" />子流程
          </button>
        </div>
        <button
          aria-label="撤销结构操作"
          :disabled="!history.length"
          @click="undo()"
        >
          <q-icon name="undo" />
        </button>
        <button
          aria-label="重做"
          :disabled="!future.length"
          @click="undo(true)"
        >
          <q-icon name="redo" />
        </button>
        <button
          class="canvas-action"
          @click="newCanvas = true"
          aria-label="新建画布"
        >
          <q-icon name="note_add" /> 新建画布
        </button>
        <RecorderDialog :flow="recorderFlow" @append="append" />
        <AIFlowDialog
          :flows="flows"
          :globals="globals"
          :current="current.id"
          :parent="group.id"
          :selection="chosen"
          :command-id="modelValue.features?.code"
          @run="runDraft"
          @apply="replace"
        />
        <button class="canvas-action" @click="transfer = true">
          <q-icon name="code" /> 代码与导入
        </button>
        <button
          class="canvas-action"
          v-if="visible('manager')"
          @click="manager = 'edit'"
        >
          <q-icon name="tune" /> 流程管理
        </button>
        <button @click="help = true" aria-label="画布帮助">
          <q-icon name="help_outline" />
        </button>
        <button v-if="visible('save')" @click="send('save')">保存</button>
        <button v-if="visible('apply')" @click="send('apply')">插入脚本</button>
        <button
          v-if="visible('run')"
          class="primary"
          :class="{ stopping: isRunning }"
          @click="send('run')"
        >
          <q-icon :name="isRunning ? 'stop' : 'play_arrow'" />{{
            isRunning ? "停止" : "运行"
          }}
        </button>
      </div>
      <div class="row no-wrap col workspace">
        <Palette
          ref="palette"
          v-show="opened"
          :targets="targets"
          :loop="trail.some((g) => g.owner?.kind === 'repeat')"
          :match="trail.some((g) => g.owner?.kind === 'switch')"
          @close="opened = false"
          @insert="insert"
        />
        <div class="column col no-wrap" style="min-width: 0">
          <div v-if="trail.length > 1" class="line crumb">
            <button @click="up(trail.length - 2)" aria-label="返回上层画布">
              <q-icon name="arrow_back" />
            </button>
            <template v-for="(g, i) in trail" :key="g.id"
              ><q-icon v-if="i" name="chevron_right" /><button
                :disabled="i === trail.length - 1"
                @click="up(i)"
              >
                {{ g.owner ? g.owner.label + " / " : "" }}{{ g.label }}
              </button></template
            >
          </div>
          <FlowOutline
            v-if="view.outline"
            :key="current.id"
            editable
            :info="structure.get(current.id)"
            :step="
              running?.flow === current.id
                ? running
                : running?.callers?.find((c) => c.flow === current.id)
            "
            :status="running ? '执行中' : ''"
            :selected="chosen"
            @select="focus"
            @choose="choose"
            @action="action"
            @add="openInsert"
            @reorder="reorder"
            @insert="insertAt"
            @locate="locate"
            @canvas="returnToCanvas"
          />
          <Board
            v-else
            :key="current.id"
            :flow-id="current.id"
            title="开始"
            :active-group="group.id"
            :list="current.nodes"
            :vertical="vertical"
            @direction="toggleLayout"
            @outline="view.outline = true"
            :selected="chosen"
            @choose="choose"
            @action="action"
            @position="move"
            @wire="wire"
            @drop="insert"
            @demo="demo"
            @add="openInsert"
            @delete="erase"
          />
        </div>
        <Inspector
          v-if="selected"
          :key="chosen"
          :flows="flows"
          :draft="selected"
          :locals="current.locals"
          @enter="enter(selected, $event)"
          @append="add(chosen)"
          @action="action"
          @close="choose(null)"
        />
      </div>
      <q-menu
        v-if="pick"
        :model-value="true"
        :target="pick.element"
        no-parent-event
        no-refocus
        anchor="center right"
        self="center left"
        :offset="[10, 0]"
        class="composer-canvas action-menu insert-menu"
        @show="quickPalette?.focus()"
        @hide="pick = null"
      >
        <Palette
          ref="quickPalette"
          popup
          :targets="targets"
          :loop="pick.loop"
          :match="pick.match"
          @insert="insertHere"
          @close="pick = null"
        />
      </q-menu>
      <Manager
        v-if="manager"
        :flows="flows"
        :active="part"
        :globals="globals"
        :creating="manager === 'add'"
        @close="manager = ''"
        @apply="replace"
      />
      <Transfer
        v-if="transfer"
        :flows="flows"
        @apply="replace"
        @close="transfer = false"
      />
      <q-dialog :model-value="!!pending" @hide="pending = null"
        ><q-card class="q-pa-lg"
          >删除此节点和内部所有步骤？<q-card-actions align="right"
            ><q-btn flat label="取消" v-close-popup /><q-btn
              color="negative"
              label="确认删除"
              @click="erase(pending, true)" /></q-card-actions></q-card
      ></q-dialog>
      <q-dialog v-model="help"
        ><q-card class="composer-canvas stack q-pa-lg"
          ><strong>使用画布</strong>
          <div>
            从左侧添加节点。移动卡片只改变位置，拖动端口连线可以调整执行顺序。
          </div>
          <div>
            积木视图中可拖动调整顺序，点击行编辑参数，点击加号添加分支步骤。循环体可折叠，在「输出」设置汇总结果。
          </div>
          <div>
            输入类型选择「引用」即可选用上游结果。按 Delete 或退格删除选中节点。
          </div>
          <button v-if="visible('clear')" class="danger" @click="clear = true">
            清空所有流程</button
          ><button class="primary" v-close-popup>知道了</button>
        </q-card></q-dialog
      >
      <q-dialog v-model="newCanvas">
        <q-card class="q-pa-lg">
          <b>新建空白画布？</b>
          <p class="q-mt-sm">
            {{
              standalone
                ? "当前未保存的编辑将丢失，已保存的命令不受影响。"
                : "将替换当前画布中的流程，可使用撤销恢复。"
            }}
          </p>
          <q-card-actions align="right">
            <q-btn flat label="取消" v-close-popup />
            <q-btn
              unelevated
              color="primary"
              label="新建"
              @click="startCanvas"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>
      <q-dialog v-model="clear"
        ><q-card class="q-pa-lg"
          >清空所有流程？<q-card-actions
            ><q-btn flat label="取消" v-close-popup /><q-btn
              label="清空"
              color="negative"
              @click="
                replace([flow()]);
                help = false;
                clear = false;
              " /></q-card-actions></q-card
      ></q-dialog>
    </template>
  </div>
</template>
<script setup>
import { themeBackground } from "js/options/themes";
import { ref, computed, shallowRef, watch } from "vue";
import { useQuasar } from "quasar";
import CompactCanvas from "./canvas/CompactCanvas.vue";
import { walk } from "js/composer/core/document";
import Palette from "./canvas/Palette.vue";
import FlowOutline from "./canvas/FlowOutline.vue";
import { view } from "js/composer/canvas/viewPreferences";
import { overview } from "js/composer/core/overview";
import Manager from "./canvas/Manager.vue";
import Transfer from "./canvas/Transfer.vue";
import Inspector from "./canvas/Inspector.vue";
import Board from "./canvas/Board.vue";
import AIFlowDialog from "./canvas/AIFlowDialog.vue";
import RecorderDialog from "./canvas/RecorderDialog.vue";
import { useDocument } from "js/composer/canvas/useDocument";
import { flow } from "js/composer/core/document";
const props = defineProps({
  modelValue: Object,
  standalone: Boolean,
  disabledControlButtons: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:modelValue", "action"]);
const {
  flows,
  running,
  isRunning,
  part,
  current,
  trail,
  selected,
  chosen,

  group,
  manager,
  globals,
  transfer,
  targets,
  history,
  future,
  palette,
  opened,
  pending,
  warning,
  recorderFlow,
  focus,
  enter,
  up,
  choose,
  add,
  insert,
  wire,
  reorder,
  move,
  erase,
  action,
  vertical,
  toggleLayout,

  replace,
  append,
  demo,
  send,
  undo,
} = useDocument(props, emit);
const structure = computed(() => overview(flows.value));
function returnToCanvas() {
  const selectedRow = structure.value
    .get(current.value.id)
    .rows.find((r) => r.id === chosen.value);
  if (selectedRow) locate(selectedRow);
  else view.outline = false;
}
function locate(row) {
  for (const { node } of row.path) {
    const owner = structure.value
      .get(current.value.id)
      .rows.find((r) => r.id === node)?.n;
    if (owner?.folded) owner.folded = false;
  }
  choose(row.id, row.path);
  view.outline = false;
}
function insertAt(id, route, key) {
  choose(id, route);
  insert(key);
}
const newCanvas = ref(false);
function startCanvas() {
  newCanvas.value = false;
  if (props.standalone) emit("action", "new");
  else replace([flow()]);
}
const visible = (k) => !props.disabledControlButtons.includes(k),
  help = ref(false),
  clear = ref(false);
const q = useQuasar();
const compact = computed(() => q.screen.width < 1060 || q.screen.height < 630);
const pick = shallowRef(null),
  quickPalette = ref();
function runDraft(command) {
  // 试运行固定在结果窗口显示，不触发正式命令的自动粘贴、退出等输出动作。
  emit("action", "run", {
    ...props.modelValue,
    ...command,
    program: "quickcomposer",
    output: "text",
  });
}
function openInsert(id, route, element) {
  const owners = [...walk(current.value.nodes)].filter((n) =>
    route.some((step) => step.node === n.id)
  );
  pick.value = {
    id,
    route,
    element,
    loop: owners.some((n) => n.kind === "repeat"),
    match: owners.some((n) => n.kind === "switch"),
  };
}
function insertHere(key) {
  const { id, route } = pick.value;
  pick.value = null;
  choose(id, route);
  insert(key);
}
watch(compact, (small) => {
  if (small) pick.value = null;
});
defineExpose({ send });
</script>
<style scoped>
.workspace {
  position: relative;
  min-height: 0;
  --config-width: clamp(386px, 31vw, 526px);
}
.editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}
.top {
  border-top: 1px solid var(--edge);
  background: var(--ground);
  padding: 9px 14px;
  min-height: 54px;
}
.tabs button.executing {
  box-shadow: inset 0 -3px #e59018;
}
.tabs,
.crumb {
  overflow: auto;
  white-space: nowrap;
  scrollbar-width: thin;
}
.crumb {
  padding: 6px;
  border-bottom: 1px solid var(--edge);
}
.notice {
  background: var(--wash);
  text-align: center;
  font-size: 12px;
  padding: 4px;
}
</style>
