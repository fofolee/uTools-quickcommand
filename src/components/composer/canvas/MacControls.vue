<template>
  <div class="stack">
    <small v-if="dynamic && resolved.text"
      >{{ resolved.historical ? "使用上次运行的应用名预览" : "从引用读取" }} ·
      {{ app }}</small
    >
    <div v-else-if="dynamic" class="line">
      <small>{{
        temporary
          ? "临时预览 · " + temporary
          : "暂无可用结果，选择预览应用不会修改引用。"
      }}</small>
      <MacAppSelector label="选择预览应用" @select="temporary = $event" />
    </div>
    <div class="line">
      <button type="button" class="jump" :disabled="busy" @click="load('')">
        <q-icon name="refresh" />{{ menu ? "读取菜单栏" : "读取窗口按钮" }}
      </button>
      <button
        v-if="menu && target"
        type="button"
        class="jump"
        :disabled="busy"
        @click="load(target)"
      >
        读取下级菜单
      </button>
    </div>
    <small v-if="busy">正在读取 {{ app }}…</small>
    <small v-else-if="error" role="alert">{{ error }}</small>
    <Picker
      v-else-if="options.length"
      :label="menu ? '选择菜单项' : '选择窗口按钮'"
      :icon="menu ? 'menu' : 'smart_button'"
      :options="options"
      :model-value="target"
      :placeholder="parent ? parent + ' 的子菜单' : '从 ' + app + ' 选择'"
      @update:model-value="emit('select', $event)"
    />
  </div>
</template>
<script setup>
import { computed, ref, watch, inject } from "vue";
import MacAppSelector from "../common/varinput/MacAppSelector.vue";
import { previewBinding } from "js/composer/canvas/previewBinding";
import Picker from "./Picker.vue";

const props = defineProps({ node: Object });
const emit = defineEmits(["select"]);
const flow = inject("currentFlow"),
  sources = inject("upstream"),
  { values } = inject("trace");
const temporary = ref("");
const dynamic = computed(() => props.node.inputs[0]?.type !== "literal");
const resolve = (input) =>
  previewBinding(input, flow.value, sources.value, values);
const resolved = computed(() => resolve(props.node.inputs[0]));
const app = computed(() => resolved.value.text || temporary.value);
const target = computed(() => resolve(props.node.inputs[1]).text);
watch(
  [() => props.node.id, () => props.node.inputs[0]],
  () => {
    temporary.value = "";
  },
  { deep: true }
);
const menu = computed(
  () => props.node.op === "quickcomposer.macos.tools.clickMenu"
);
const options = ref([]),
  busy = ref(false),
  error = ref(""),
  parent = ref("");
let revision = 0;
watch([app, () => props.node.id], () => {
  revision++;
  busy.value = false;
  error.value = "";
  options.value = [];
});
async function load(path) {
  const current = ++revision;
  busy.value = true;
  error.value = "";
  options.value = [];
  try {
    if (!app.value)
      throw Error(
        dynamic.value
          ? "请先选择预览应用，或运行上游节点获取应用名。"
          : "请先选择或填写应用名称。"
      );
    const tools = window.quickcomposer?.macos?.tools;
    if (!tools?.listMenus) throw Error("请在 Mac 上重新打开新版快捷命令插件。");
    const names = menu.value
      ? await tools.listMenus(app.value, path)
      : await tools.listButtons(app.value);
    if (current !== revision) return;
    parent.value = path;
    options.value = [...new Set(names)].map((label) => ({
      label,
      value: path ? path + " > " + label : label,
    }));
    if (!names.length) error.value = "未找到可选项";
  } catch (e) {
    if (current === revision)
      error.value = e.message
        .split("Error: ")
        .pop()
        .replace(/ \(-2700\)\s*$/, "");
  } finally {
    if (current === revision) busy.value = false;
  }
}
</script>
