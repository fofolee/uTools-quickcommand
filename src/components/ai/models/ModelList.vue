<template>
  <div class="catalog">
    <div class="search row items-center no-wrap">
      <q-input
        class="col"
        borderless
        dense
        clearable
        v-model="query"
        placeholder="搜索模型"
      >
        <template #prepend><q-icon name="search" size="18px" /></template>
      </q-input>
      <q-btn
        round
        dense
        flat
        icon="refresh"
        size="sm"
        :loading="busy"
        aria-label="刷新模型"
        @click="load"
      />
    </div>
    <div v-if="!busy && !filtered.length" class="q-py-sm text-caption">
      {{ error || (models.length ? "没有匹配的模型" : "暂无可用模型") }}
    </div>
    <q-list class="models">
      <q-item
        v-for="m in filtered"
        :key="m.id"
        dense
        clickable
        :active="m.id === config.model"
        @click="$emit('pick', m)"
      >
        <ModelIcon :config="{ model: m.id, name: m.label, apiType: config.apiType }" class="q-mr-sm self-center" />
        <q-item-section>{{ m.label }}</q-item-section
        ><q-icon v-if="m.vision" name="image" color="primary" size="16px"
          ><q-tooltip>支持图片输入</q-tooltip></q-icon
        >
        <q-icon v-if="m.id === config.model" name="check" />
      </q-item>
    </q-list>
  </div>
</template>
<script setup>
import ModelIcon from "./ModelIcon.vue";
import { ref, computed, onMounted } from "vue";
import { listModels } from "js/ai/modelConfig";
const props = defineProps({
  config: { type: Object, required: true },
  loader: { type: Function, default: listModels },
});
defineEmits(["pick"]);
const query = ref(""),
  models = ref([]),
  busy = ref(false),
  error = ref("");
const filtered = computed(() =>
  models.value.filter((m) =>
    (m.label + " " + m.id)
      .toLowerCase()
      .includes((query.value || "").trim().toLowerCase())
  )
);
async function load() {
  busy.value = true;
  error.value = "";
  models.value = [];
  try {
    models.value = await props.loader({ ...props.config });
  } catch (e) {
    error.value = e.message || "获取失败，请刷新重试";
  } finally {
    busy.value = false;
  }
}
onMounted(load);
</script>
<style scoped>
.catalog {
  padding: 5px;
  overflow-wrap: anywhere;
  font-size: 13px;
}
.search {
  gap: 5px;
  margin-bottom: 4px;
}
.search .q-field {
  font-size: 12px;
}
.search :deep(.q-field__control),
.search :deep(.q-field__marginal) {
  height: 30px;
  min-height: 30px;
}
.search :deep(.q-field__control) {
  padding: 0 8px;
  border-radius: 8px;
  --menu-field-bg: color-mix(in srgb, var(--utools-font-color) 5%, transparent);
  background: var(--menu-field-bg);
}
.search :deep(.q-field__control:focus-within) {
  box-shadow: inset 0 0 0 1px var(--q-primary);
}
.models {
  max-height: 165px;
  overflow: auto;
}
.q-item {
  align-items: center;
  border-radius: 7px;
  padding: 7px 8px;
}
.q-item--active {
  background: color-mix(in srgb, var(--q-primary) 10%, transparent);
  font-weight: 600;
}
</style>
