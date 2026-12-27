<template>
  <q-btn
    flat
    dense
    no-caps
    class="model-picker"
    :class="{ empty: !modelValue.model }"
    icon="layers"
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
      style="border-radius: 10px; overflow-x: hidden"
      @before-show="refresh"
      @hide="reset"
      @keydown.esc.stop
    >
      <div class="picker-body">
        <template v-if="!provider">
          <div v-if="configs.length" class="section-title">已配置</div>
          <q-item
            v-for="item in configs"
            :key="item.id"
            dense
            clickable
            @click="choose(item)"
          >
            <q-item-section class="ellipsis">{{
              item.name || item.model
            }}</q-item-section>
            <q-icon
              v-if="item.id === modelValue.id"
              name="check"
              color="primary"
            />
          </q-item>
          <div class="section-title">
            {{ configs.length ? "添加模型" : "选择接入方式" }}
          </div>
          <q-item
            v-for="p in providers"
            :key="p.value"
            clickable
            :disable="p.value === 'utools' && !supportsUTools"
            :data-provider="p.value"
            @click="connect(p)"
          >
            <q-item-section side
              ><q-icon :name="p.icon" size="19px" color="primary"
            /></q-item-section>
            <q-item-section
              ><q-item-label>{{ p.label }}</q-item-label>
              <q-item-label caption>{{
                p.value === "utools" && !supportsUTools
                  ? "当前 uTools 不支持"
                  : p.note
              }}</q-item-label>
            </q-item-section>
            <q-item-section side
              ><q-icon name="chevron_right" size="16px"
            /></q-item-section>
          </q-item>
        </template>
        <template v-else>
          <div class="row items-center q-mb-xs">
            <q-btn
              flat
              dense
              round
              size="sm"
              icon="arrow_back"
              aria-label="返回"
              @click="reset"
            />
            <strong class="q-ml-xs">{{ provider.label }}</strong>
            <q-space />
            <q-btn
              flat
              dense
              round
              size="sm"
              icon="refresh"
              aria-label="刷新模型"
              :loading="busy"
              @click="load"
            />
          </div>
          <div v-if="form.apiType === 'utools'" class="note">
            发送消息会使用 uTools 账户余额。选中模型即可保存。
          </div>
          <div v-else class="q-gutter-y-sm q-px-xs">
            <q-input
              outlined
              dense
              v-model.trim="form.apiUrl"
              label="服务地址"
              placeholder="https://api.openai.com/v1"
              @update:model-value="invalidate"
            />
            <q-input
              v-if="form.apiType === 'openai'"
              outlined
              dense
              type="password"
              v-model.trim="form.apiToken"
              label="API Key"
              @update:model-value="invalidate"
            />
            <q-input
              outlined
              dense
              v-model.trim="form.model"
              label="模型 ID"
              @keyup.enter="saveManual"
            >
              <template #append
                ><q-btn
                  flat
                  dense
                  size="sm"
                  label="获取列表"
                  :disable="!form.apiUrl || busy"
                  @click="load"
              /></template>
            </q-input>
            <q-btn
              no-caps
              unelevated
              color="primary"
              size="sm"
              class="full-width"
              label="保存并使用"
              :disable="!form.model || !form.apiUrl"
              @click="saveManual"
            />
          </div>
          <div class="note" v-if="error">{{ error }}</div>
          <q-list class="models">
            <q-item
              v-for="m in models"
              :key="m.id"
              clickable
              dense
              @click="save(m)"
            >
              <q-item-section>{{ m.label }}</q-item-section
              ><q-icon name="add" size="15px" />
            </q-item>
          </q-list>
        </template>
      </div>
    </q-menu>
  </q-btn>
</template>
<script>
import {
  providers,
  createConfig,
  listModels,
  readConfigs,
  saveConfigs,
} from "js/ai/modelConfig";
export default {
  props: { modelValue: { type: Object, required: true } },
  emits: ["update:modelValue"],
  data: () => ({
    configs: [],
    providers,
    supportsUTools: !!window.utools.allAiModels,
    provider: null,
    form: null,
    models: [],
    busy: false,
    error: "",
    open: false,
    request: 0,
  }),
  mounted() {
    this.refresh();
    window.addEventListener("qc-models-changed", this.refresh);
  },
  beforeUnmount() {
    window.removeEventListener("qc-models-changed", this.refresh);
  },
  methods: {
    refresh() {
      this.configs = readConfigs().filter((c) => c.model);
      const id = this.modelValue.id || localStorage.getItem("qc.lastModel");
      this.$emit(
        "update:modelValue",
        this.configs.find((c) => c.id === id) || this.configs[0] || {}
      );
    },
    choose(config) {
      localStorage.setItem("qc.lastModel", config.id);
      this.$emit("update:modelValue", config);
      this.open = false;
    },
    connect(p) {
      this.provider = p;
      this.form = createConfig(p.value);
      if (p.value === "utools") this.load();
    },
    invalidate() {
      this.request++;
      this.models = [];
      this.error = "";
      this.busy = false;
    },
    reset() {
      this.invalidate();
      this.provider = null;
      this.form = null;
    },
    async load() {
      const id = ++this.request;
      this.busy = true;
      this.error = "";
      this.models = [];
      try {
        const items = await listModels({ ...this.form });
        if (id !== this.request) return;
        this.models = items;
        if (!items.length) this.error = "暂无可用模型，请刷新或选择其他服务";
      } catch (e) {
        if (id === this.request)
          this.error = e.message || "无法获取模型，请重试";
      } finally {
        if (id === this.request) this.busy = false;
      }
    },
    saveManual() {
      if (this.form.model && this.form.apiUrl)
        this.save({ id: this.form.model, label: this.form.model });
    },
    save(m) {
      const configs = readConfigs();
      const config = { ...this.form, model: m.id, name: m.label };
      const existing = configs.find(
        (c) =>
          c.apiType === config.apiType &&
          c.model === m.id &&
          c.apiUrl === config.apiUrl &&
          c.apiToken === config.apiToken
      );
      if (!existing) saveConfigs([...configs, config]);
      this.choose(existing || config);
    },
  },
};
</script>
<style scoped>
.model-picker {
  max-width: 200px;
  min-width: 0;
  padding: 3px 8px;
  border-radius: 8px;
  font-size: 12px;
}
.model-picker :deep(.q-btn__content) {
  flex-wrap: nowrap;
  min-width: 0;
}
.model-picker :deep(i) {
  font-size: 16px;
  margin-inline: 3px;
}
.empty {
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
  color: var(--q-primary);
}
:global(.body--dark .model-picker.empty) {
  color: color-mix(in srgb, var(--q-primary) 60%, white);
}
.picker-body {
  box-sizing: border-box;
  width: 290px;
  padding: 8px;
  background: var(--utools-bg-color);
  font-size: 13px;
}
.picker-body .q-item {
  border-radius: 8px;
  padding: 8px 10px;
  align-items: center;
}
.picker-body .q-item__section--side {
  padding-right: 9px;
}
.note,
.section-title {
  font-size: 12px;
  opacity: 0.72;
  padding: 5px 10px;
}
.models {
  max-height: 160px;
  overflow: auto;
  overflow-wrap: anywhere;
}
</style>
