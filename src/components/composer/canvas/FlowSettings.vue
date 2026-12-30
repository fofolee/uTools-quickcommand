<template>
  <aside ref="panel">
    <section v-if="current.id !== 'main'">
      <div class="line">
        <q-icon name="tune" /><b>子流程设置</b><q-space />
        <button class="danger" :disabled="linked" @click="emit('remove')">
          <q-icon name="delete_outline" /> 移除子流程
        </button>
      </div>
      <small v-if="linked">解除其他流程的调用后才可移除。</small>
      <label>显示名称<input v-model="current.label" /></label>
      <details>
        <summary>脚本中的函数标识 · {{ current.name }}</summary>
        <label
          >函数标识<input v-model.trim="current.name" :disabled="calledByName"
        /></label>
        <small v-if="calledByName"
          >脚本或表达式正在使用此标识，请先调整相关调用。</small
        >
      </details>
    </section>
    <section v-for="group in groups" :key="group.key">
      <div class="line">
        <q-icon :name="group.icon" /><b>{{ group.title }}</b>
        <span class="count">{{ current[group.key].length }}</span
        ><q-space />
        <button
          v-if="group.key === 'locals'"
          class="jump"
          @click="create('password')"
        >
          <q-icon name="lock_outline" />添加密码变量
        </button>
        <button class="jump" @click="create(group.key)">
          <q-icon name="add" />添加{{ group.name }}
        </button>
      </div>
      <small>{{ group.tip }}</small>
      <div v-for="(p, i) in current[group.key]" :key="p.id" class="entry stack">
        <div class="line">
          <span class="order">{{ i + 1 }}</span>
          <input
            :data-group="group.key"
            v-model="p.label"
            :aria-label="group.name + '名称'"
            :placeholder="group.name + '名称'"
          />
          <code class="ellipsis"
            >{{ p.symbol
            }}<q-tooltip :delay="500">{{
              "脚本标识 " + p.symbol + "，修改名称不会影响引用"
            }}</q-tooltip></code
          >
          <button
            class="trash"
            :disabled="used.has(p.id)"
            aria-label="移除"
            @click="current[group.key].splice(i, 1)"
          >
            <q-icon name="delete_outline" />
            <q-tooltip :delay="350">{{
              used.has(p.id) ? "请先解除相关引用或写入" : "移除" + group.name
            }}</q-tooltip>
          </button>
        </div>
        <small v-if="used.has(p.id)">使用中 · 解除引用或写入后可移除</small>
        <template v-if="p.password">
          <div class="line">
            <q-icon name="lock_outline" />
            <b>本机密码</b>
            <small>{{
              passwords[p.id] === null
                ? "待清除"
                : passwords[p.id]
                ? "待保存"
                : configured(p)
                ? "已设置"
                : "待配置"
            }}</small>
            <q-space />
            <button
              v-if="configured(p)"
              class="danger"
              @click="
                emit('password', p.id, passwords[p.id] === null ? '' : null)
              "
            >
              {{ passwords[p.id] === null ? "撤销清除" : "清除本机密码" }}
            </button>
          </div>
          <input
            type="password"
            autocomplete="new-password"
            aria-label="本机密码"
            :placeholder="
              configured(p) ? '输入新密码以替换，留空不变' : '请输入本机密码'
            "
            :value="passwords[p.id] || ''"
            @input="emit('password', p.id, $event.target.value)"
          />
          <small
            >仅在本机加密保存，其他设备和分享接收者需单独配置。只在可信流程中引用。</small
          >
        </template>
        <Binding
          v-else-if="group.key === 'locals'"
          label="初始值"
          v-model="p.initial"
          :available="[
            ...globals,
            ...current.params,
            ...current.locals.slice(0, i),
          ]"
        />
      </div>
    </section>
    <section v-if="globals.length">
      <div class="line">
        <q-icon name="bolt" /><b>uTools 触发数据</b><q-space /><small
          >只读</small
        >
      </div>
      <small>运行命令时自动传入。在节点输入框中按 / 即可引用。</small>
      <div v-for="g in globals" :key="g.id" class="trigger line">
        <span>{{ g.label }}</span
        ><q-space /><code>{{ g.symbol }}</code>
      </div>
    </section>
  </aside>
</template>
<script setup>
import Binding from "./Binding.vue";
import { computed, nextTick, ref } from "vue";
const props = defineProps({
  draft: Object,
  passwords: Object,
  globals: Array,
  linked: Boolean,
  calledByName: Boolean,
});
const emit = defineEmits(["create", "remove", "password"]);
const saved = new Set(
  props.draft.locals
    .filter((p) => p.password && window.qcFlowPasswords?.has(p.id))
    .map((p) => p.id)
);
const configured = (p) => saved.has(p.id);
const panel = ref();
const current = computed(() => props.draft);
const groups = [
  {
    key: "params",
    name: "参数",
    title: "传入参数",
    icon: "input",
    tip: "调用子流程时，按这里的顺序传入数据。例如为「收件人」传入邮箱地址。",
  },
  {
    key: "locals",
    name: "变量",
    title: "流程变量",
    icon: "data_object",
    tip: "仅在当前流程内使用。先设置初始值，之后可在节点的「输出」中同步写入新值。",
  },
].filter((g) => g.key !== "params" || props.draft.id !== "main");
const used = computed(() => {
  const ids = new Set();
  function collect(v) {
    if (!v || typeof v !== "object" || v.type === "literal") return;
    if (v.type === "reference") ids.add(v.source);
    if (v.writeTo) ids.add(v.writeTo);
    Object.values(v).forEach(collect);
  }
  collect(props.draft.nodes);
  collect(props.draft.locals);
  return ids;
});
async function create(key) {
  emit("create", key);
  if (key === "password") key = "locals";
  await nextTick();
  const inputs = panel.value.querySelectorAll('[data-group="' + key + '"]');
  const input = inputs[inputs.length - 1];
  input.focus();
  input.select();
  input.closest(".entry").scrollIntoView({ block: "nearest" });
}
</script>
<style scoped>
aside {
  overflow: auto;
  border-left: 1px solid var(--edge);
  background: var(--ground);
}
section {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding: 16px 18px;
}
section + section {
  border-top: 1px solid var(--edge);
}
section > .line:first-child > i {
  color: var(--blue);
  font-size: 18px;
}
.count,
.order {
  font-size: 12px;
  color: var(--blue);
  background: var(--wash);
  border-radius: 7px;
  min-width: 21px;
  text-align: center;
  line-height: 21px;
}
small,
summary,
label {
  font-size: 12px;
  color: var(--sub);
  line-height: 1.65;
}
summary {
  cursor: pointer;
}
label input,
details input {
  margin-top: 4px;
}
.entry {
  padding: 11px;
  border: 1px solid var(--edge);
  border-radius: 12px;
  background: var(--base);
}
.entry:focus-within {
  border-color: var(--blue);
}
.entry > .line > input {
  flex: 1;
  width: 0;
  min-width: 0;
  font-weight: 600;
  padding: 6px 7px;
}
.entry code {
  max-width: 28%;
}
code {
  font-size: 12px;
  color: var(--sub);
  overflow-wrap: anywhere;
}
.trash {
  padding: 4px;
  color: var(--sub);
}
.trash:hover {
  color: var(--q-negative);
}
.trigger {
  font-size: 13px;
  flex-wrap: wrap;
}
</style>
