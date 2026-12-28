<template>
  <q-dialog :model-value="true" @hide="$emit('close')">
    <q-card class="bp manager">
      <header class="line">
        <b>流程与数据</b><q-space /><button
          aria-label="关闭"
          @click="$emit('close')"
        >
          <q-icon name="close" />
        </button>
      </header>
      <div class="row no-wrap col" style="min-height: 0">
        <nav class="stack">
          <button
            v-for="f in draft"
            :key="f.id"
            :class="{ on: f === current }"
            @click="selected = f.id"
          >
            {{ f.label || "未命名" }} · {{ f.nodes.length }}
          </button>
          <button class="jump" @click="add">＋ 新建子流程</button>
        </nav>
        <main class="stack" :key="current.id">
          <div class="line">
            <strong>{{ current.label }}</strong
            ><q-space /><button
              v-if="selected !== 'main'"
              class="danger"
              :disabled="linked"
              @click="remove"
            >
              移除子流程
            </button>
          </div>
          <small v-if="linked">有其他流程调用此流程，解除调用后可移除。</small>
          <template v-if="selected !== 'main'">
            <div class="line">
              <label>名称<input v-model="current.label" /></label
              ><label>函数标识<input v-model.trim="current.name" /></label>
            </div>
            <div class="line">
              <b>传入参数</b><q-space /><button
                class="jump"
                @click="create('params')"
              >
                ＋ 添加参数
              </button>
            </div>
            <small
              >参数顺序就是调用顺序。子流程可在左侧节点库中直接添加。</small
            >
            <div v-for="(p, i) in current.params" :key="p.id" class="line">
              <input v-model="p.label" aria-label="参数名称" /><code>{{
                p.symbol
              }}</code
              ><button @click="current.params.splice(i, 1)">移除</button>
            </div>
          </template>
          <div class="line">
            <b>流程变量</b><q-space /><button
              class="jump"
              @click="create('locals')"
            >
              ＋ 添加变量
            </button>
          </div>
          <small
            >文本直接填写，数字可切换类型。节点按固定标识引用，修改显示名称不会断开引用。</small
          >
          <section v-for="(p, i) in current.locals" :key="p.id" class="stack">
            <div class="line">
              <input aria-label="变量名称" v-model="p.label" /><code>{{
                p.symbol
              }}</code
              ><button @click="current.locals.splice(i, 1)">移除</button>
            </div>
            <Binding
              label="初始值"
              v-model="p.initial"
              :available="[
                ...globals,
                ...current.params,
                ...current.locals.slice(0, i),
              ]"
            />
          </section>
          <b>节点输出</b>
          <div v-for="o in outputs" :key="o.id" class="line">
            <span>{{ o.owner }}</span
            ><q-space /><b>{{ o.label }}</b>
          </div>
          <small v-if="!outputs.length">此流程暂无输出。</small>
          <template v-if="globals.length"
            ><b>uTools 触发数据</b>
            <div v-for="g in globals" :key="g.id" class="line">
              {{ g.label }}<q-space /><code>{{ g.symbol }}</code>
            </div></template
          >
        </main>
      </div>
      <footer class="line">
        <span class="danger">{{ error }}</span
        ><q-space /><button @click="$emit('close')">取消</button
        ><button
          class="primary"
          :disabled="!!error"
          @click="$emit('apply', draft, selected)"
        >
          应用更改
        </button>
      </footer>
    </q-card>
  </q-dialog>
</template>
<script setup>
import { computed, ref } from "vue";
import { flow, port, copy, walk, results, literal } from "../core/document";
import { identifier } from "../core/ast";
import Binding from "./Binding.vue";
const props = defineProps({
  flows: Array,
  active: String,
  globals: Array,
  creating: Boolean,
});
defineEmits(["close", "apply"]);
const draft = ref(copy(props.flows)),
  selected = ref(props.active);
const current = computed(() =>
  draft.value.find((f) => f.id === selected.value)
);
const linked = computed(() =>
  draft.value.some(
    (f) =>
      f.id !== selected.value &&
      [...walk(f.nodes)].some(
        (n) => n.target === selected.value || n.callback === current.value.name
      )
  )
);
const outputs = computed(() =>
  [...walk(current.value.nodes)]
    .filter((n) => !n.disabled && n.wait !== "callback")
    .flatMap((n) => results(n).map((p) => ({ ...p, owner: n.label })))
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
  const f = current.value,
    local = key === "locals";
  let i = 1;
  const prefix = local ? "value" : "arg";
  while ([...f.params, ...f.locals].some((p) => p.symbol === prefix + i)) i++;
  const p = port(prefix + i, prefix + i);
  if (local) p.initial = literal("");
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
.manager {
  display: flex;
  flex-direction: column;
  width: 820px;
  height: 610px;
  max-width: 94vw;
  max-height: 90vh;
  border-radius: 18px;
}
header,
footer {
  padding: 15px 22px;
  border-bottom: 1px solid var(--edge);
}
header {
  font-size: 16px;
}
nav {
  width: 196px;
  padding: 16px;
  background: var(--soft);
  overflow: auto;
}
nav button {
  text-align: left;
}
main {
  padding: 22px;
  flex: 1;
  overflow: auto;
}
section {
  border-radius: 12px;
  border: 1px solid var(--edge);
  padding: 12px;
}
footer {
  border-block: 1px solid var(--edge) 0;
}
</style>
