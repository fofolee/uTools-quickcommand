<template>
  <button type="button" class="jump" :aria-label="label">
    <q-icon name="apps" /> {{ label }}
    <q-menu
      ref="menu"
      class="composer-canvas action-menu"
      :offset="[0, 6]"
      @before-show="load"
    >
      <input
        v-model="query"
        aria-label="搜索应用"
        placeholder="应用名称或 Bundle ID"
        autofocus
        @keydown.stop.enter.prevent="chooseFirst"
      />
      <q-list dense role="listbox" class="app-list" :key="query">
        <q-item v-if="loading">正在读取应用…</q-item>
        <q-item v-else-if="message" role="alert">{{ message }}</q-item>
        <q-item v-else-if="!groups.length">没有匹配的应用</q-item>
        <section
          v-for="group in groups"
          :key="group.label"
          role="group"
          :aria-label="group.label"
        >
          <div class="group-label">
            {{ group.label }} · {{ group.items.length }}
          </div>
          <q-item
            v-for="app in group.items"
            :key="app.id || app.name"
            v-close-popup
            clickable
            role="option"
            @click="emit('select', app.value)"
          >
            <q-item-section>
              {{ app.name }}<small class="ellipsis">{{ app.id }}</small>
            </q-item-section>
          </q-item>
        </section>
      </q-list>
      <small v-if="groups.some((g) => !g.running)"
        >选择已安装应用不会启动它，请在读取前启动。</small
      >
    </q-menu>
  </button>
</template>
<script setup>
import { computed, ref } from "vue";
const props = defineProps({
  preferId: Boolean,
  label: { type: String, default: "选择应用" },
});
const emit = defineEmits(["select"]);
const menu = ref();
const query = ref(""),
  apps = ref([]),
  loading = ref(false),
  message = ref("");
const groups = computed(() => {
  const term = query.value.trim().toLowerCase();
  const matches = apps.value.filter((app) =>
    (app.name + " " + app.id).toLowerCase().includes(term)
  );
  return [true, false]
    .map((running) => ({
      running,
      label: running ? "运行中" : "已安装",
      items: matches.filter((app) => app.running === running),
    }))
    .filter((g) => g.items.length);
});
async function load() {
  query.value = message.value = "";
  apps.value = [];
  if (loading.value) return;
  loading.value = true;
  try {
    const tools = window.quickcomposer?.macos?.tools;
    if (!tools?.listApplications)
      throw Error("请在 Mac 上重新打开新版快捷命令插件。");
    const list = await tools.listApplications();
    const seen = new Set(),
      duplicates = new Set();
    for (const app of list) {
      if (seen.has(app.name)) duplicates.add(app.name);
      seen.add(app.name);
    }
    apps.value = list
      .map((app) => ({
        ...app,
        value:
          app.id && (props.preferId || duplicates.has(app.name))
            ? app.id
            : app.name,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  } catch (e) {
    message.value = e.message || "读取应用失败";
  } finally {
    loading.value = false;
  }
}
function chooseFirst(event) {
  if (event.isComposing || !groups.value.length) return;
  emit("select", groups.value[0].items[0].value);
  menu.value.hide();
}
</script>
<style scoped>
.app-list {
  width: 282px;
  max-height: min(320px, 45vh);
  overflow: auto;
}
.group-label {
  position: sticky;
  top: 0;
  background: var(--paper);
  color: var(--sub);
  font-size: 12px;
  padding: 6px 10px;
  z-index: 1;
}
</style>
