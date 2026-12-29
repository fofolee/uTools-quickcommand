<template>
  <nav class="web-bar">
    <strong
      ><i class="material-icons">terminal</i> 快捷命令
      <small>WEB</small></strong
    >
    <button
      v-for="(label, id) of pages"
      :key="id"
      :class="{ active: page === id }"
      @click="navigate(id)"
    >
      {{ label }}
    </button>
    <span class="spacer" />
    <span class="connection"
      ><i :class="{ online: linked }" />{{
        linked
          ? "uTools " + web.host.version + " · " + count + " 条命令"
          : "本地模式"
      }}</span
    >
    <span class="mode">{{
      web.remote ? "真实 API · 谨慎操作" : "仅保存到浏览器"
    }}</span>
    <button
      v-if="linked"
      @click="refresh"
      title="重新读取插件命令，保留本地副本"
    >
      <i class="material-icons">sync</i> 刷新
    </button>
    <button @click="panel.showModal()">
      <i class="material-icons">tune</i> 调试
    </button>
  </nav>
  <dialog ref="panel" class="web-panel">
    <header>
      <b>Web 调试</b
      ><button @click="panel.close()" aria-label="关闭调试">
        <i class="material-icons">close</i>
      </button>
    </header>
    <section>
      <div class="status">
        <strong>{{ linked ? "开发版已连接" : "本地模式" }}</strong
        ><small v-if="linked"
          >{{ web.host.windowType }} · {{ web.host.platform }} ·
          {{ web.host.version }}</small
        >
      </div>
      <p v-if="web.remote">
        真实 API 代理已开启。编辑器使用浏览器副本，脚本可直接影响插件和电脑。
      </p>
      <p v-else>
        插件命令以只读方式载入。编辑、停用和删除只影响此浏览器。仅运行可信脚本。
      </p>
      <div class="stats">
        <div v-for="[label, value] in stats" :key="label">
          <span>{{ label }}</span
          ><b>{{ value }}</b>
        </div>
      </div>
      <button class="verify" @click="verify">检查编排兼容性</button>
      <span class="report">{{ report || "只转换和编译，不执行命令" }}</span>
      <div v-for="item of failures" :key="item.name" class="fail">
        {{ item.name }} · {{ item.message }}
      </div>
      <hr />
      <label v-if="!web.remote"
        >导入虚拟文件（刷新清空）
        <input type="file" multiple @change="importFiles"
      /></label>
      <p v-if="paths.length">{{ paths.join("、") }}</p>
      <hr />
      <div class="status">
        <strong>脚本 API</strong
        ><small
          >当前环境检测到 {{ api.filter((r) => r.available).length }} /
          {{ api.length }} 个方法</small
        >
      </div>
      <div class="filters">
        <input placeholder="搜索 API 或关键词" v-model="query" /><select
          v-model="filter"
        >
          <option value="">全部</option>
          <option value="yes">已接入</option>
          <option value="no">未接入</option>
        </select>
      </div>
      <div class="results">
        <div v-for="r in filtered" :key="r.name">
          <code :title="r.description">{{ r.name }}</code
          ><small :class="{ ok: r.available }">{{ statusOf(r) }}</small>
        </div>
      </div>
    </section>
  </dialog>
</template>
<script setup>
import { computed, ref } from "vue";
import { Notify } from "quasar";
import { generateFlowsCode } from "src/blueprint/runtime";
import { useCommandManager } from "js/commandManager";
import apiIndex from "../../../plugin/lib/mcp/apiIndex.json";
const props = defineProps({ router: Object, root: Object });
const web = window.qcWeb,
  count = ref(web.count),
  linked = computed(() => count.value != null);
const panel = ref(),
  report = ref(""),
  failures = ref([]),
  query = ref(""),
  filter = ref("");
const paths = ref([]);
async function importFiles(event) {
  try {
    paths.value = await web.files.importFiles(event.target.files);
  } catch (e) {
    Notify.create(e.message);
  }
  event.target.value = "";
}
const pages = {
  configuration: "命令管理",
  code: "运行脚本",
  composer: "可视化编排",
};
const page = computed(() => props.router.currentRoute.value.name);
const manager = useCommandManager();
const commands = computed(() => Object.values(manager.state.allQuickCommands));
const flows = computed(() =>
  commands.value.filter((c) => c.program === "quickcomposer")
);
const stats = computed(() => [
  ["插件命令", count.value ?? "—"],
  ["当前列表（含内置）", commands.value.length],
  ["可视化编排", flows.value.length],
  [
    "含旧版流程",
    flows.value.filter((c) => c.flows?.some((f) => f.version !== 2)).length,
  ],
]);
function verify() {
  failures.value = [];
  for (const cmd of flows.value)
    try {
      generateFlowsCode(cmd.flows);
    } catch (e) {
      failures.value.push({ name: cmd.features.explain, message: e.message });
    }
  report.value =
    flows.value.length -
    failures.value.length +
    " / " +
    flows.value.length +
    " 条编排转换与编译通过";
}
async function refresh() {
  try {
    count.value = await web.refresh();
    report.value = "";
    failures.value = [];
    Notify.create("已读取 " + count.value + " 条插件命令");
  } catch (e) {
    Notify.create("刷新失败，已保留当前数据。" + e.message);
  }
}
async function navigate(id) {
  if (
    props.root.$refs.view?.isEditorShow &&
    !confirm("切换页面会关闭编辑器，确定继续？")
  )
    return;
  if (page.value === id) return;
  await web.events.out?.();
  await props.router.replace("/");
  await web.enter(id);
}
// Reuse each namespace within the inventory. A getter can be an RPC.
const namespaces = new Map();
function lookup(name) {
  if (namespaces.has(name)) return namespaces.get(name);
  const i = name.lastIndexOf(".");
  const owner = i < 0 ? window : lookup(name.slice(0, i));
  const value = owner?.[name.slice(i + 1)];
  namespaces.set(name, value);
  return value;
}
const api = Object.entries(apiIndex)
  .filter(
    ([name, d]) =>
      d.method && /^(utools|quickcommand|quickcomposer)\./.test(name)
  )
  .map(([name, d]) => {
    let value;
    try {
      value = lookup(name);
    } catch {
      value = undefined;
    }
    return {
      name,
      description: d.docs.join(" "),
      available: typeof value === "function",
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));
namespaces.clear();
const inventory = ref(null);
if (web.remote)
  web
    .call("api.inventory")
    .then((methods) => {
      inventory.value = methods;
    })
    .catch((e) => Notify.create("无法核对插件 API " + e.message));
function statusOf(row) {
  const host = inventory.value?.[row.name];
  if (row.available) return host === false ? "Web 本地" : "已接入";
  if (host === true) return "Web 缺失";
  if (host === false) return "插件未提供";
  return "未接入";
}
const filtered = computed(() =>
  api.filter(
    (r) =>
      (!filter.value || r.available === (filter.value === "yes")) &&
      (r.name + " " + r.description)
        .toLowerCase()
        .includes(query.value.toLowerCase())
  )
);
</script>
<style scoped>
.web-bar,
.web-bar strong,
.web-bar button,
.web-panel button,
.web-panel header,
.status,
.results div,
.filters,
.connection {
  display: flex;
  align-items: center;
  gap: 8px;
}
.web-bar {
  height: 44px;
  position: fixed;
  inset: 0 0 auto;
  padding: 0 16px;
  background: #18252d;
  color: #e6eeef;
  font: 13px system-ui;
  gap: 4px;
}
strong {
  font-weight: 650;
}
.web-bar strong {
  margin-right: 18px;
  font-size: 14px;
}
.web-bar strong i,
.web-bar strong small {
  color: #69e1ce;
}
.web-bar strong small {
  font-size: 10px;
  letter-spacing: 1px;
}
button {
  cursor: pointer;
  border: none;
  background: none;
  border-radius: 6px;
  font: inherit;
  color: inherit;
  padding: 6px 12px;
  white-space: nowrap;
}
button:hover,
.active {
  background: #34464e;
}
.active {
  color: #83ebd7;
}
.material-icons {
  font-size: 17px;
}
.spacer {
  flex: 1;
}
.mode,
.connection {
  font-size: 12px;
  color: #becdd2;
  margin-right: 12px;
}
.connection i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #bdc3ca;
}
.connection .online {
  background: #58dac1;
}
.web-panel {
  width: min(690px, 94vw);
  background: #fff;
  color: #192e3b;
  border: 0;
  border-radius: 18px;
  padding: 0;
  font: 14px system-ui;
  box-shadow: 0 24px 88px #11263d33;
}
.web-panel::backdrop {
  background: #10212d60;
}
.web-panel header,
.status,
.results div {
  justify-content: space-between;
}
.web-panel header {
  padding: 16px 22px;
  background: #f3f8f8;
  font-size: 17px;
}
.web-panel section {
  padding: 22px 26px;
}
.web-panel p,
.web-panel small,
.stats span {
  color: #657686;
}
.web-panel p {
  font-size: 13px;
  margin: 8px 0 16px;
}
.stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  margin-bottom: 16px;
}
.stats div {
  background: #f4f7f9;
  border-radius: 9px;
  padding: 12px;
}
.stats span {
  font-size: 12px;
}
.stats b {
  display: block;
  font-size: 24px;
  margin-top: 5px;
}
.web-panel .verify {
  display: inline-flex;
  background: #007c72;
  color: white;
  padding: 8px 12px;
}
.web-panel button:hover {
  background: #185454;
  color: #fff;
}
.report,
.ok {
  color: #007c72 !important;
  font-size: 13px;
  margin-left: 12px;
}
.fail {
  color: #963a2e;
}
.filters {
  margin: 14px 0;
}
.filters input,
.filters select {
  padding: 9px;
  border-radius: 6px;
  border: 1px solid #ccd8de;
  background: white;
  color: #192e3b;
}
.filters input {
  flex: 1;
}
.results {
  height: min(32vh, 300px);
  overflow: auto;
}
.results div {
  border-bottom: 1px solid #edf1f4;
  padding: 8px;
}
.results code {
  font-size: 13px;
}
.web-panel hr {
  border: 0;
  border-top: 1px solid #e1e7ea;
  margin: 20px 0;
}
@media (max-width: 970px) {
  .mode,
  .web-bar strong {
    display: none;
  }
}
@media (max-width: 720px) {
  .connection {
    display: none;
  }
  .web-bar button {
    font-size: 12px;
    padding: 5px;
  }
}
</style>
<style>
body.qc-web #q-app {
  position: fixed;
  inset: 44px 0 0;
  transform: translateZ(0);
  overflow: hidden;
}
body.qc-web #q-app .config-page-container {
  height: 100%;
}
</style>
