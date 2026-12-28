<template>
  <q-dialog :model-value="true" @hide="$emit('close')">
    <q-card class="studio settings">
      <header class="row items-center no-wrap">
        <q-icon name="account_tree" color="primary" size="20px" /><strong
          >流程管理</strong
        ><q-space /><q-btn
          flat
          dense
          icon="close"
          aria-label="关闭流程管理"
          v-close-popup
        />
      </header>
      <div class="row no-wrap col" style="min-height: 0">
        <nav>
          <button
            v-for="f in flows"
            :key="f.id"
            :class="{ active: f.id === flow.id }"
            @click="select(f)"
          >
            <q-icon :name="f.id === 'main' ? 'home' : 'functions'" /><span
              class="col ellipsis"
              >{{ f.label }}</span
            ><small>{{ f.commands.length }} 步</small>
          </button>
          <q-btn
            flat
            color="primary"
            icon="add"
            label="新建子流程"
            @click="add"
          />
        </nav>
        <main :key="flow.id">
          <div class="row items-center">
            <strong>{{ main ? "主流程" : "子流程设置" }}</strong
            ><q-space /><q-btn
              v-if="!main"
              flat
              dense
              color="negative"
              label="删除子流程"
              @click="confirm = true"
            />
          </div>
          <p class="muted">
            {{
              main
                ? "运行时从这里开始。流程变量只在本流程内生效。"
                : "在其他节点的变量菜单中选择此流程即可调用。更名后请同步修改引用。"
            }}
          </p>
          <div class="row no-wrap q-gutter-sm" v-if="!main">
            <q-input
              filled
              dense
              class="col"
              label="显示名称"
              v-model="draft.label"
            />
            <q-input
              filled
              dense
              class="col"
              label="调用名称"
              v-model.trim="draft.name"
            />
          </div>
          <div class="segments">
            <button
              v-for="(name, i) in sections"
              :key="name"
              :class="{ active: tab === i }"
              @click="tab = i"
            >
              {{ name }}
            </button>
          </div>
          <template v-if="tab === 0">
            <div
              v-for="type in main ? ['var'] : ['param', 'var']"
              :key="type"
              class="section"
            >
              <div class="row items-center">
                <b>{{ type === "param" ? "输入参数" : "流程变量" }}</b
                ><q-space /><q-btn
                  flat
                  dense
                  color="primary"
                  icon="add"
                  :label="type === 'param' ? '添加参数' : '添加变量'"
                  @click="create(type)"
                />
              </div>
              <p class="muted">
                {{
                  type === "param"
                    ? "调用时从左到右传入，顺序与下方一致。"
                    : "文本无需加引号，数字、数组或计算请选表达式。"
                }}
              </p>
              <div
                v-for="v in draft.customVariables.filter(
                  (v) => v.type === type
                )"
                :key="draft.customVariables.indexOf(v)"
                class="row items-center no-wrap q-gutter-xs q-mb-sm"
              >
                <q-input
                  dense
                  filled
                  v-model.trim="v.name"
                  label="名称"
                  class="col"
                />
                <template v-if="type === 'var'">
                  <q-select
                    filled
                    dense
                    options-dense
                    :model-value="modes.get(v)"
                    :options="['文本', '表达式']"
                    @update:model-value="setMode(v, $event)"
                  />
                  <q-input
                    filled
                    dense
                    :model-value="display(v)"
                    @update:model-value="input(v, $event)"
                    label="初始值"
                    class="col"
                  />
                </template>
                <q-btn
                  round
                  dense
                  flat
                  icon="delete_outline"
                  aria-label="删除变量"
                  @click="
                    draft.customVariables.splice(
                      draft.customVariables.indexOf(v),
                      1
                    )
                  "
                />
              </div>
            </div>
          </template>
          <template v-else>
            <p class="muted">
              {{
                tab === 1
                  ? "在节点的「输出」中设置名称，下游即可引用。分支未执行时，值可能为空。"
                  : "命令触发时由宿主提供。"
              }}
            </p>
            <div
              v-for="v in listed"
              :key="v.name + v.sourceCommand.id"
              class="line"
            >
              <code>{{ v.name }}</code
              ><span
                >{{
                  v.type === "output"
                    ? "第 " + (v.sourceCommand.index + 1) + " 步 · "
                    : ""
                }}{{ v.sourceCommand.label }}</span
              >
            </div>
            <div class="muted" v-if="!listed.length">
              暂无{{ sections[tab] }}
            </div>
          </template>
        </main>
      </div>
      <footer class="row items-center">
        <span class="text-negative col">{{ error }}</span
        ><q-btn flat label="取消" v-close-popup /><q-btn
          unelevated
          color="primary"
          label="完成"
          :disable="!!error"
          @click="
            save();
            $emit('commit');
          "
        />
      </footer>
      <q-dialog v-model="confirm"
        ><q-card class="q-pa-lg"
          ><b>删除「{{ flow.label }}」及其全部节点？</b>
          <p>
            {{
              referenced
                ? "请先移除引用此流程的调用节点。"
                : "请同步调整手写代码中的调用。"
            }}
          </p>
          <q-card-actions align="right"
            ><q-btn flat label="取消" v-close-popup /><q-btn
              color="negative"
              label="确认删除"
              :disable="referenced"
              @click="
                confirm = false;
                $emit('delete', flow.id);
              " /></q-card-actions></q-card
      ></q-dialog>
    </q-card>
  </q-dialog>
</template>
<script setup>
import { computed, ref, reactive, watch } from "vue";
import { validateVariableName } from "js/common/variableValidator";
import { outputs } from "js/composer/workflow/variables";
import { parseExpression } from "@babel/parser";
const props = defineProps({ flow: Object, flows: Array, globals: Array });
const emit = defineEmits([
  "update",
  "delete",
  "select",
  "add",
  "close",
  "commit",
]);
const draft = ref(),
  modes = reactive(new Map()),
  tab = ref(0),
  confirm = ref(false);
const referenced = computed(() =>
  props.flows.some(
    (f) =>
      f.id !== props.flow.id &&
      f.commands.some(
        (c) =>
          c.call?.id === props.flow.id || c.callbackFunc === props.flow.name
      )
  )
);
const main = computed(() => props.flow.id === "main");
const sections = ["变量与参数", "节点输出", "触发数据"];
const listed = computed(() =>
  tab.value === 1 ? outputs(props.flow) : props.globals
);
watch(
  () => props.flow.id,
  () => {
    const { label, name, customVariables } = props.flow;
    draft.value = {
      label,
      name,
      customVariables: window.lodashM.cloneDeep(customVariables),
    };
    modes.clear();
    tab.value = 0;
    for (const v of draft.value.customVariables) {
      let text = false;
      try {
        text = typeof JSON.parse(v.value) === "string";
      } catch {}
      modes.set(v, text ? "文本" : "表达式");
    }
  },
  { immediate: true }
);
function display(v) {
  return modes.get(v) === "文本" ? JSON.parse(v.value) : v.value;
}
function input(v, value) {
  v.value = modes.get(v) === "文本" ? JSON.stringify(value) : value;
}
function setMode(v, mode) {
  const value = display(v);
  modes.set(v, mode);
  input(v, String(value ?? ""));
}
function create(type) {
  const list = draft.value.customVariables;
  let i = 1;
  while (list.some((v) => v.name === type + i)) i++;
  const v = {
    name: type + i,
    type,
    ...(type === "var" ? { value: '""' } : {}),
  };
  list.push(v);
  modes.set(v, "文本");
}
const error = computed(() => {
  const { label, name, customVariables: list } = draft.value;
  if (!label?.trim()) return "请填写显示名称";
  if (
    !main.value &&
    (!validateVariableName(name).isValid ||
      props.flows.some((f) => f.id !== props.flow.id && f.name === name))
  )
    return "调用名称无效或已存在";
  const used = new Set();
  for (const v of list) {
    const valid = validateVariableName(v.name || "");
    if (!valid.isValid) return valid.error;
    if (used.has(v.name)) return "名称重复：" + v.name;
    used.add(v.name);
    if (v.type === "var" && v.value)
      try {
        parseExpression(String(v.value));
      } catch {
        return v.name + " 的表达式不完整";
      }
  }
  return "";
});
function save() {
  if (!error.value) emit("update", draft.value);
}
function select(f) {
  if (!error.value) {
    save();
    emit("select", f.id);
  }
}
function add() {
  if (!error.value) {
    save();
    emit("add");
  }
}
</script>
<style scoped>
.settings {
  width: 850px;
  max-width: 94vw;
  height: 600px;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  background: var(--sheet);
}
header,
footer {
  padding: 15px 22px;
  gap: 10px;
  border-bottom: 1px solid var(--stroke);
}
strong {
  font-size: 16px;
}
nav {
  width: 205px;
  padding: 14px 10px;
  background: var(--soft);
  overflow: auto;
}
nav button:not(.q-btn) {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  text-align: left;
  padding: 11px;
}
nav .active {
  color: var(--accent);
  background: var(--sheet);
}
main {
  flex: 1;
  overflow: auto;
  padding: 22px;
}
p {
  margin: 6px 0 16px;
  font-size: 12px;
}
.section {
  margin-top: 18px;
}
.line {
  display: flex;
  justify-content: space-between;
  padding: 12px 0;
  border-bottom: 1px solid var(--stroke);
}
code {
  color: var(--accent);
}
footer {
  border-top: 1px solid var(--stroke);
  border-bottom: 0;
}
</style>
