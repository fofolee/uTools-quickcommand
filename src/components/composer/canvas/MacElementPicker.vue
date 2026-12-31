<template>
  <div class="stack">
    <div class="line">
      <button
        v-if="mode === 'window'"
        type="button"
        class="jump"
        :disabled="busy"
        @click="pick(null, 'application')"
      >
        拾取应用
      </button>
      <button type="button" class="jump" :disabled="busy" @click="pick()">
        <q-icon name="my_location" />{{ busy ? "正在拾取…" : pickLabel }}
      </button>
      <button
        v-if="canEnumerate"
        type="button"
        class="jump"
        :disabled="busy"
        @click="enumerate"
      >
        浏览窗口元素
      </button>
    </div>
    <div v-if="items.length" class="stack">
      <div class="line">
        <button
          class="jump"
          :disabled="!parent || type !== 'tree'"
          @click="back"
        >
          上一级
        </button>
        <button v-if="type !== 'tree' || query" class="jump" @click="drill(0)">
          查看层级
        </button>
        <q-space /><button @click="items = []">收起</button>
      </div>
      <Picker
        label="枚举元素类型"
        v-model="type"
        :options="types"
        icon="filter_list"
      />
      <input
        v-model.trim="query"
        type="search"
        aria-label="搜索窗口控件"
        placeholder="搜索控件名称、类型或标识"
      />
      <small
        >{{
          query
            ? "搜索结果"
            : type !== "tree"
            ? "窗口内匹配元素"
            : items[parent].name || items[parent].kind
        }}
        · {{ visible.length }} 项</small
      >
      <div class="elements">
        <div v-for="item in visible" :key="item.id" class="line">
          <button
            class="element"
            :disabled="!supported(item)"
            @click="pick(item)"
          >
            <span>{{ item.name || "（无名称）" }}</span>
            <small>{{ item.kind }} · 第 {{ sequence(item) }} 个</small>
            <small v-if="useLocator(item)">{{ item.locator }}</small>
            <small v-if="item.location">{{ item.location }}</small>
          </button>
          <button
            v-if="children.has(item.id)"
            class="jump"
            @click="drill(item.id)"
          >
            下钻 ›
          </button>
        </div>
      </div>
      <small v-if="!visible.length"
        >未找到匹配控件。请检查搜索词，或确认应用向 macOS 暴露了控件。</small
      >
    </div>
    <small :role="error ? 'alert' : 'status'">{{
      error || message || help
    }}</small>
  </div>
</template>
<script setup>
import { computed, watch, inject, ref, onBeforeUnmount } from "vue";
import { macPickerMode, pickedFields } from "js/composer/canvas/macPicker";
import Picker from "./Picker.vue";
import { macElementTypes } from "js/composer/commands/macosCommands";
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
const query = ref("");
const items = ref([]),
  parent = ref(0),
  type = ref("tree");
const names = new Map(macElementTypes.map((o) => [o.value, o.label]));
const types = computed(() => {
  const counts = new Map();
  for (const item of items.value)
    counts.set(item.kind, (counts.get(item.kind) || 0) + 1);
  return [
    { label: "按层级查看", value: "tree" },
    { label: "全部元素 (" + items.value.length + ")", value: "all" },
    {
      label: "全部输入框 (" + items.value.filter((i) => i.input).length + ")",
      value: "input",
    },
    ...Array.from(counts, ([kind, count]) => ({
      value: kind,
      label: (names.get(kind) || kind) + " (" + count + ")",
      detail: names.has(kind) ? kind : "",
    })).sort((a, b) => a.label.localeCompare(b.label, "zh-CN")),
  ];
});
const children = computed(() => {
  const groups = new Map();
  for (const entry of items.value) {
    if (!groups.has(entry.parent)) groups.set(entry.parent, []);
    groups.get(entry.parent).push(entry);
  }
  return groups;
});
const visible = computed(() => {
  if (type.value === "tree" && !query.value)
    return children.value.get(parent.value) || [];
  const rows = items.value.filter((i) => {
    if (type.value === "input") return i.input;
    return ["tree", "all"].includes(type.value) || i.kind === type.value;
  });
  if (!query.value) return rows;
  const term = query.value.toLowerCase();
  return rows.filter((item) =>
    [item.name || "（无名称）", item.kind, item.locator]
      .join(" ")
      .toLowerCase()
      .includes(term)
  );
});
function drill(id) {
  query.value = "";
  type.value = "tree";
  parent.value = id;
}
const mode = macPickerMode(props.node.op);
const pickLabel =
  {
    window: "拾取窗口",
    windowTitle: "拾取窗口",
    finderWindow: "拾取访达窗口",
    application: "拾取应用",
    pressButton: "拾取按钮",
    fillInput: "拾取输入框",
    clickRow: "拾取列表行",
  }[mode] || "拾取元素";
const canEnumerate = [
  "clickElement",
  "waitElement",
  "fillInput",
  "pressButton",
  "clickRow",
].includes(mode);
const help =
  "指向目标，按 ⌥ 确认或 Esc 取消。" +
  (mode === "window"
    ? "拾取应用会清空窗口 ID，拾取窗口仅适用于本次打开的窗口。"
    : mode === "finderWindow"
    ? "访达窗口的顺序变化时，索引也会变化。"
    : mode === "application"
    ? "只回填所属应用。"
    : "请先切到目标应用。");
function useLocator(item) {
  return (
    item.locator && ["clickElement", "waitElement", "fillInput"].includes(mode)
  );
}
function sequence(item) {
  if (useLocator(item))
    return mode === "fillInput" ? item.inputLocatorIndex : item.locatorIndex;
  return mode === "fillInput" ? item.inputIndex ?? item.index : item.index;
}
function supported(item) {
  if (mode === "fillInput") return item.input;
  if (mode === "clickRow") return item.kind === "AXRow";
  if (mode === "pressButton") return item.kind === "AXButton" && !!item.name;
  return names.has(item.kind);
}
function back() {
  drill(items.value[parent.value].parent);
}
const resolve = (i) =>
  previewBinding(props.node.inputs[i], flow.value, sources.value, values)
    .text || "";
const app = computed(() => resolve(0));
const title = computed(() => (mode === "pressButton" ? "" : resolve(1)));
watch([app, title], () => {
  items.value = [];
});
async function enumerate() {
  busy.value = true;
  error.value = message.value = "";
  items.value = [];
  try {
    const tools = window.quickcomposer?.macos?.tools;
    if (!tools?.listElements) throw Error("请重新打开新版快捷命令插件后枚举。");
    const name = app.value,
      windowTitle = title.value;
    if (!name) throw Error("请先填写应用名称或运行上游节点。");
    const rows = await tools.listElements(name, windowTitle);
    if (disposed || app.value !== name || title.value !== windowTitle) return;
    if (!rows.length) throw Error("未找到窗口元素，请确认目标窗口已打开。");
    items.value = rows;
    drill(0);
    if (mode === "fillInput") type.value = "input";
    if (mode === "clickRow" || mode === "pressButton") {
      const role = mode === "clickRow" ? "AXRow" : "AXButton";
      if (rows.some((i) => i.kind === role)) type.value = role;
    }
    message.value = "点击控件回填标识或名称及序号，灰色项不适用于当前操作。";
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
function fromList(item, filter) {
  const name = useLocator(item) ? item.locator : item.name || "（无名称）";
  const result = {
    app: app.value,
    windowTitle: title.value,
    kind: item.kind,
    name,
    index: sequence(item),
  };
  if (mode === "clickRow") {
    const rows = items.value.filter(
      (i) => i.kind === "AXRow" && i.name.includes(filter)
    );
    result.index = rows.indexOf(item) + 1;
    if (!result.index) throw Error("所选行不符合当前筛选条件");
  }
  return result;
}
async function pick(item, requested = mode) {
  const { inputs } = props.node;
  const filter = mode === "clickRow" ? resolve(2) : "";
  busy.value = true;
  error.value = message.value = "";
  try {
    const tools = window.quickcomposer?.macos?.tools;
    if (!item && !tools?.pickElement)
      throw Error("请重新打开新版快捷命令插件后再拾取。");
    if (mode === "clickRow" && inputs[2]?.type === "reference" && !filter)
      throw Error("请先运行上游节点获取筛选条件。");
    const snapshot = JSON.stringify(inputs);
    const result = item
      ? fromList(item, filter)
      : await tools.pickElement(requested, filter);
    if (disposed) return;
    if (snapshot !== JSON.stringify(props.node.inputs))
      throw Error("参数已修改，请重新拾取。");
    const { app, id, kind, name, index } = result;
    const fields = pickedFields(props.node.op, requested, result);
    for (const [key, value] of Object.entries(fields)) {
      const input = inputs[key];
      if (!input || ["literal", "omit"].includes(input.type)) continue;
      const bound = resolve(key);
      if (
        bound !== String(value) &&
        !(
          key === "0" &&
          requested !== "finderWindow" &&
          (bound === app || (id && bound === id))
        )
      )
        throw Error("拾取结果与现有引用不符，已保留原参数。");
      delete fields[key];
    }
    emit("apply", fields);
    items.value = [];
    message.value =
      "已拾取 · " +
      app +
      " / " +
      (kind === "AXApplication" ? "应用" : names.get(kind) || kind || "") +
      " " +
      (mode === "clickRow" ? "第 " + index + " 条匹配行" : name) +
      (requested === "window" ? " · 窗口关闭后 ID 失效" : "") +
      (mode === "clickElement" &&
      ["AXTextField", "AXComboBox", "AXTextArea"].includes(kind)
        ? " · 如需输入内容，请用「填写输入框」"
        : "");
  } catch (e) {
    error.value = String(e.message || e)
      .split("Error: ")
      .pop()
      .replace(/ \(-2700\)\s*$/, "");
  } finally {
    busy.value = false;
  }
}
</script>
<style scoped>
.elements {
  max-height: 210px;
  overflow: auto;
}
.element {
  flex: 1;
  text-align: left;
  overflow-wrap: anywhere;
  min-width: 0;
  padding: 6px;
}
.element small {
  display: block;
}
.element:enabled:hover {
  background: var(--wash);
}
</style>
