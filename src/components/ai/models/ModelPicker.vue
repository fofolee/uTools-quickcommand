<template>
  <div class="model-picker">
    <q-btn
      flat
      dense
      no-caps
      class="trigger"
      :class="{ empty: !modelValue.model }"
      :icon="providerOf(modelValue.apiType)?.icon || 'layers'"
      icon-right="expand_more"
      :aria-label="modelValue.model || '选择模型'"
    >
      <span class="ellipsis">{{
        modelValue.name || modelValue.model || "选择模型"
      }}</span>
      <q-menu
        v-model="open"
        :offset="[0, 8]"
        anchor="top left"
        self="bottom left"
        :transition-duration="0"
        style="border-radius: 12px; overflow-x: hidden"
        @before-show="refresh"
        @hide="catalog = false"
        @keydown.esc.stop
      >
        <div class="picker-body">
          <template v-if="catalog">
            <div class="row items-center">
              <q-btn
                round
                flat
                dense
                size="sm"
                icon="arrow_back"
                aria-label="返回"
                @click="catalog = false"
              /><strong class="q-ml-xs">uTools AI</strong>
            </div>
            <div class="note">发送消息会使用 uTools 账户余额</div>
            <ModelList
              :config="{
                apiType: 'utools',
                model: modelValue.apiType === 'utools' ? modelValue.model : '',
              }"
              @pick="addUTools"
            />
          </template>
          <template v-else>
            <div class="note">
              {{ configs.length ? "切换模型" : "选择接入方式" }}
            </div>
            <q-list v-if="configs.length" class="saved">
              <q-item
                v-for="item in configs"
                :key="item.id"
                clickable
                :active="item.id === modelValue.id"
                @click="choose(item)"
              >
                <q-icon
                  :name="providerOf(item.apiType)?.icon || 'layers'"
                  size="18px"
                />
                <q-item-section class="q-mx-sm"
                  ><q-item-label lines="1">{{
                    item.name || item.model
                  }}</q-item-label>
                  <q-item-label caption lines="1"
                    >{{ providerOf(item.apiType)?.label }}
                    {{
                      item.name && item.name !== item.model ? item.model : ""
                    }}</q-item-label
                  >
                </q-item-section>
                <q-icon v-if="item.id === modelValue.id" name="check" />
              </q-item>
            </q-list>
            <q-separator v-if="configs.length" class="q-my-xs" />
            <q-item
              v-for="p in configs.length
                ? providers.filter((p) => p.value === 'utools')
                : providers"
              :key="p.value"
              clickable
              :disable="p.value === 'utools' && !supportsUTools"
              :data-provider="p.value"
              @click="
                p.value === 'utools' ? (catalog = true) : configure(p.value)
              "
            >
              <q-icon :name="p.icon" color="primary" size="18px" />
              <q-item-section class="q-mx-sm">
                <q-item-label>{{
                  configs.length ? "更多 uTools AI 模型" : p.label
                }}</q-item-label>
                <q-item-label v-if="!configs.length" caption>{{
                  p.value === "utools" && !supportsUTools
                    ? "当前版本不支持"
                    : p.note
                }}</q-item-label>
              </q-item-section>
              <q-icon name="chevron_right" />
            </q-item>
            <q-item v-if="configs.length" clickable @click="configure()"
              ><q-icon name="tune" size="18px" /><q-item-section class="q-ml-sm"
                >添加和管理模型</q-item-section
              ></q-item
            >
          </template>
        </div>
      </q-menu>
    </q-btn>
    <q-dialog v-model="settings" @keydown.esc.stop
      ><AIConfig
        :initial-provider="initialProvider"
        :selected-id="modelValue.id"
        @save="onSave"
    /></q-dialog>
  </div>
</template>
<script setup>
import { ref, onMounted, onBeforeUnmount } from "vue";
import {
  providers,
  providerOf,
  supportsUTools,
  createConfig,
  matchModel,
  readConfigs,
  saveConfigs,
} from "js/ai/modelConfig";
import AIConfig from "./AIConfig.vue";
import ModelList from "./ModelList.vue";
const props = defineProps({
  modelValue: { type: Object, default: () => ({}) },
  embedded: Boolean,
});
const emit = defineEmits(["update:modelValue"]);
const configs = ref([]),
  open = ref(false),
  catalog = ref(false),
  settings = ref(false),
  initialProvider = ref("");
function refresh() {
  configs.value = readConfigs().filter((c) => c.model);
  // 编排命令保存独立的配置快照，不能在打开时替换。
  if (props.embedded && props.modelValue.model) return;
  const id =
    props.modelValue.id ||
    (!props.embedded && localStorage.getItem("qc.lastModel"));
  emit(
    "update:modelValue",
    configs.value.find((c) => String(c.id) === String(id)) ||
      configs.value[0] ||
      {}
  );
}
function choose(item) {
  if (!props.embedded) localStorage.setItem("qc.lastModel", item.id);
  emit("update:modelValue", { ...item });
  open.value = false;
}
function configure(provider = "") {
  open.value = false;
  initialProvider.value = provider;
  settings.value = true;
}
function onSave(item) {
  settings.value = false;
  if (item) choose(item);
}
function addUTools(m) {
  const all = readConfigs();
  const config = { ...createConfig("utools"), model: m.id, name: m.label };
  const old = matchModel(all, config);
  if (!old) saveConfigs([...all, config]);
  choose(old || config);
}
onMounted(() => {
  refresh();
  window.addEventListener("qc-models-changed", refresh);
});
onBeforeUnmount(() => window.removeEventListener("qc-models-changed", refresh));
defineExpose({ open, configure });
</script>
<style scoped>
.model-picker {
  min-width: 0;
  max-width: 205px;
}
.trigger {
  max-width: 100%;
  padding: 3px 6px;
  border-radius: 8px;
  font-size: 12px;
}
.trigger :deep(.q-btn__content) {
  flex-wrap: nowrap;
  min-width: 0;
}
.trigger :deep(i) {
  font-size: 16px;
  margin-inline: 3px;
}
.empty {
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
  color: var(--q-primary);
}
:global(.body--dark .model-picker .empty) {
  color: color-mix(in srgb, var(--q-primary) 60%, white);
}
.picker-body {
  width: 282px;
  padding: 7px;
  background: var(--utools-bg-color);
  font-size: 13px;
}
.picker-body .q-item {
  border-radius: 8px;
  padding: 8px 10px;
  align-items: center;
  min-height: 34px;
}
.saved {
  max-height: 190px;
  overflow: auto;
}
.note {
  font-size: 12px;
  opacity: 0.72;
  padding: 5px 9px;
}
</style>
