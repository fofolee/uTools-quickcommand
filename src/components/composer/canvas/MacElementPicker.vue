<template>
  <div class="stack">
    <div class="line">
      <button type="button" class="jump" :disabled="busy" @click="pick">
        <q-icon name="my_location" />{{ busy ? "正在拾取…" : "拾取元素" }}
      </button>
    </div>
    <small :role="error ? 'alert' : 'status'">{{
      error || message || "切到目标应用，鼠标指向控件，按 ⌥ 确认或 Esc 取消。"
    }}</small>
  </div>
</template>
<script setup>
import { inject, ref, onBeforeUnmount } from "vue";
import { previewBinding } from "js/composer/canvas/previewBinding";
const props = defineProps({ node: Object });
const emit = defineEmits(["apply"]);
const flow = inject("currentFlow"),
  sources = inject("upstream"),
  { values } = inject("trace");
const busy = ref(false),
  error = ref(""),
  message = ref("");
let disposed = false;
onBeforeUnmount(() => {
  disposed = true;
});
async function pick() {
  const { inputs, op } = props.node;
  const mode = op.split(".").pop();
  const resolve = (i) =>
    previewBinding(inputs[i], flow.value, sources.value, values).text;
  const filter = mode === "clickRow" ? resolve(2) : "";
  busy.value = true;
  error.value = message.value = "";
  try {
    const tools = window.quickcomposer?.macos?.tools;
    if (!tools?.pickElement)
      throw Error("请重新打开新版快捷命令插件后再拾取。");
    if (mode === "clickRow" && inputs[2]?.type === "reference" && !filter)
      throw Error("请先运行上游节点获取筛选条件。");
    const snapshot = JSON.stringify(inputs);
    const result = await tools.pickElement(mode, filter);
    if (disposed) return;
    if (snapshot !== JSON.stringify(props.node.inputs))
      throw Error("参数已修改，请重新拾取。");
    const { app, id, windowTitle, kind, name, index } = result;
    const fields =
      mode === "pressButton"
        ? { 0: app, 1: name }
        : mode === "clickRow"
        ? { 0: app, 1: windowTitle, 3: index }
        : mode === "fillInput"
        ? { 0: app, 1: windowTitle, 2: name, 4: index }
        : { 0: app, 1: windowTitle, 2: kind, 3: name, 4: index };
    for (const [key, value] of Object.entries(fields)) {
      const input = inputs[key];
      if (!input || ["literal", "omit"].includes(input.type)) continue;
      const bound = resolve(key);
      if (bound !== String(value) && !(key === "0" && id && bound === id))
        throw Error("拾取结果与现有引用不符，已保留原参数。");
      delete fields[key];
    }
    emit("apply", fields);
    message.value =
      "已拾取 · " +
      app +
      " / " +
      (mode === "clickRow" ? "第 " + index + " 条匹配行" : name);
  } catch (e) {
    error.value = e.message
      .split("Error: ")
      .pop()
      .replace(/ \(-2700\)\s*$/, "");
  } finally {
    busy.value = false;
  }
}
</script>
