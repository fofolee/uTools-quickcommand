<template>
  <q-dialog :model-value="true" @hide="$emit('close')">
    <q-card
      class="composer-canvas manager"
      :style="{ '--accent': $root.activeTheme?.accent || $root.accentColor }"
    >
      <header class="line">
        <span class="mark"><q-icon name="account_tree" /></span>
        <div>
          <b>流程管理</b
          ><small>{{ draft.length }} 个流程 · {{ total }} 个节点</small>
        </div>
        <q-space /><button aria-label="关闭" @click="$emit('close')">
          <q-icon name="close" />
        </button>
      </header>
      <div class="workspace">
        <nav>
          <div class="line caption">
            全部流程<q-space /><button
              class="jump"
              aria-label="新建子流程"
              @click="add"
            >
              <q-icon name="add" />
              <q-tooltip :delay="350">新建子流程</q-tooltip>
            </button>
          </div>
          <button
            v-for="info in index.values()"
            :key="info.flow.id"
            class="flow line"
            :class="{ on: info === activeInfo }"
            @click="selected = info.flow.id"
          >
            <q-icon :name="info.flow.id === 'main' ? 'home' : 'functions'" /><b
              class="ellipsis"
              >{{ info.flow.label || "未命名" }}</b
            ><q-space /><small>{{ info.count }}</small>
          </button>
          <template
            v-for="(group, i) in [activeInfo.callers, activeInfo.targets]"
            :key="i"
          >
            <template v-if="group.size"
              ><div class="caption">{{ i ? "调用了" : "被以下流程调用" }}</div>
              <button
                v-for="f in group"
                :key="f.id"
                class="flow line"
                @click="selected = f.id"
              >
                <q-icon :name="i ? 'call_made' : 'call_received'" /><span
                  class="ellipsis"
                  >{{ f.label }}</span
                >
              </button></template
            >
          </template>
        </nav>
        <FlowOutline
          :info="activeInfo"
          :key="current.id"
          @select="selected = $event"
        />
        <FlowSettings
          :key="'settings' + current.id"
          :draft="current"
          :globals="globals"
          :linked="!!activeInfo.callers.size"
          :called-by-name="activeInfo.calledByName"
          @remove="remove"
          @create="create"
          :passwords="passwords"
          @password="setPassword"
        />
      </div>
      <footer class="line">
        <span class="danger">{{ error || saveError }}</span
        ><q-space /><button @click="$emit('close')">取消</button
        ><button class="primary" :disabled="!!error" @click="apply">
          <q-icon name="check" /> 应用更改
        </button>
      </footer>
    </q-card>
  </q-dialog>
</template>
<script setup>
import { computed, ref } from "vue";
import {
  flow,
  port,
  copy,
  literal,
  walk,
  results,
} from "js/composer/core/document";
import { savePasswords } from "js/composer/core/passwords";
import { identifier } from "js/composer/core/ast";
import FlowSettings from "./FlowSettings.vue";
import FlowOutline from "./FlowOutline.vue";
import { overview } from "js/composer/core/overview";
const props = defineProps({
  flows: Array,
  active: String,
  globals: Array,
  creating: Boolean,
});
const emit = defineEmits(["close", "apply"]);
const passwords = ref(Object.create(null));
const saveError = ref("");
function setPassword(key, text) {
  passwords.value[key] = text;
  saveError.value = "";
}
function apply() {
  if (error.value) return;
  try {
    const slots = (flows) =>
      flows.flatMap((f) => f.locals.filter((p) => p.password).map((p) => p.id));
    const active = new Set(slots(draft.value));
    const changes = Object.entries(passwords.value).filter(
      ([key, text]) => active.has(key) && text !== ""
    );
    savePasswords(changes);
    passwords.value = Object.create(null);
    emit("apply", draft.value, selected.value);
  } catch (e) {
    saveError.value = e.message;
  }
}
const draft = ref(copy(props.flows)),
  selected = ref(props.active);
const current = computed(() =>
  draft.value.find((f) => f.id === selected.value)
);
const index = computed(() => overview(draft.value, props.flows));
const activeInfo = computed(() => index.value.get(selected.value));
const total = computed(() =>
  [...index.value.values()].reduce((sum, info) => sum + info.count, 0)
);
function add() {
  let i = 1;
  while (draft.value.some((f) => f.name === "flow" + i)) i++;
  const f = flow("flow" + i, "子流程 " + i);
  draft.value.push(f);
  selected.value = f.id;
}
if (props.creating) add();
function remove() {
  draft.value.splice(draft.value.indexOf(current.value), 1);
  selected.value = "main";
}
function create(key) {
  const password = key === "password";
  if (password) key = "locals";
  const f = current.value,
    local = key === "locals";
  let i = 1;
  const prefix = password ? "password" : local ? "value" : "arg";
  const label = password ? "密码 " : local ? "变量 " : "参数 ";
  const ports = [
    ...f.params,
    ...f.locals,
    ...[...walk(f.nodes)].flatMap(results),
    ...props.globals,
  ];
  while (ports.some((p) => p.symbol === prefix + i || p.label === label + i))
    i++;
  const p = port(label + i, prefix + i);
  if (password) p.password = true;
  else if (local) p.initial = literal("");
  f[key].push(p);
}
const error = computed(() => {
  const used = new Set();
  for (const f of draft.value) {
    try {
      identifier(f.name);
    } catch {
      return "请填写有效的函数标识";
    }
    if (!f.label.trim() || used.has(f.name)) return "流程名称为空或标识重复";
    used.add(f.name);
    const vars = [...f.params, ...f.locals].map((p) => p.label.trim());
    if (vars.includes("") || new Set(vars).size !== vars.length)
      return f.label + " 的参数或变量名为空或重复";
  }
  return "";
});
</script>
<style scoped>
.composer-canvas.manager {
  display: flex;
  flex-direction: column;
  width: 1190px;
  height: 780px;
  max-width: 95vw;
  max-height: 91vh;
  border-radius: 20px;
  border: 1px solid var(--edge);
  overflow: hidden;
}
header,
footer {
  padding: 13px 21px;
}
header {
  font-size: 17px;
  border-bottom: 1px solid var(--edge);
}
header small {
  display: block;
  font-weight: 400;
}
.mark {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--wash);
  color: var(--blue);
  font-size: 23px;
  margin-right: 5px;
}
.workspace {
  display: grid;
  grid-template-columns: minmax(170px, 18%) minmax(350px, 1fr) clamp(
      360px,
      34%,
      410px
    );
  flex: 1;
  min-height: 0;
  overflow: auto;
  grid-template-rows: minmax(0, 1fr);
}
nav {
  padding: 14px 12px;
  overflow: auto;
  border-right: 1px solid var(--edge);
}
.caption {
  margin: 22px 8px 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--sub);
}
.caption:first-child {
  margin-top: 0;
}
.caption button {
  padding: 5px;
}
.flow {
  width: 100%;
  padding: 11px 9px;
  text-align: left;
  margin-bottom: 4px;
}
.flow i {
  color: var(--blue);
}
.flow small {
  font-variant-numeric: tabular-nums;
}
footer {
  border-top: 1px solid var(--edge);
}
</style>
