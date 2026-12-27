<template>
  <q-card class="config">
    <div class="row items-center q-px-md q-py-sm">
      <q-icon name="tune" size="20px" class="q-mr-sm" /><strong>AI 设置</strong>
      <q-space /><q-btn
        dense
        round
        flat
        icon="close"
        aria-label="关闭"
        v-close-popup
      />
    </div>
    <q-separator />
    <div class="layout">
      <aside>
        <q-btn
          flat
          no-caps
          align="left"
          icon="add"
          label="添加模型"
          class="nav"
          :class="{ selected: page === 'add' }"
          @click="page = 'add'"
        />
        <div class="caption">我的模型 · {{ configs.length }}</div>
        <draggable
          v-model="configs"
          item-key="id"
          handle=".drag"
          class="entries"
        >
          <template #item="{ element: c }">
            <button
              class="entry"
              :class="{ selected: page === c.id }"
              @click="page = c.id"
            >
              <q-icon class="drag" name="drag_indicator" size="16px" />
              <ModelIcon :config="c" />
              <span class="ellipsis">{{
                c.name || c.model || providerOf(c.apiType)?.label
              }}</span>
              <q-icon v-if="!valid(c)" name="edit" size="13px" />
            </button>
          </template>
        </draggable>
        <q-btn flat align="left" icon="palette" label="图标生成" class="nav"
          :class="{ selected: page === 'image' }" @click="page = 'image'" />
        <q-btn
          flat
          no-caps
          align="left"
          icon="shield"
          label="Agent 权限"
          class="nav"
          :class="{ selected: page === 'permissions' }"
          @click="page = 'permissions'"
        />
      </aside>
      <main :key="page">
        <ImageModelForm v-if="page === 'image'" v-model="image" :configs="configs" />
        <AgentPermissions v-else-if="page === 'permissions'" v-model="permissions" />
        <template v-else-if="page === 'add'">
          <strong>添加模型</strong>
          <p class="text-caption q-mt-xs">
            选择接入方式，保存后可在工作台和编辑器间共用。
          </p>
          <q-item
            v-for="p in providers"
            :key="p.value"
            clickable
            class="service"
            :disable="p.value === 'utools' && !supportsUTools"
            @click="add(p.value)"
          >
            <q-item-section avatar
              ><q-icon :name="p.icon" color="primary"
            /></q-item-section>
            <q-item-section
              ><q-item-label>{{ p.label }}</q-item-label
              ><q-item-label caption>{{ p.note }}</q-item-label></q-item-section
            >
            <q-icon name="chevron_right" class="self-center" />
          </q-item>
        </template>
        <ModelForm
          v-else-if="index >= 0"
          :config="configs[index]"
          @patch="
            Object.assign(configs[index], $event);
            error = '';
          "
          @remove="remove"
        />
      </main>
    </div>
    <q-separator />
    <div class="row items-center q-pa-sm q-gutter-x-sm">
      <span
        class="col text-caption q-pl-sm"
        :class="{ 'text-negative': error }"
        >{{ error || "拖动左侧模型可调整顺序" }}</span
      >
      <q-btn flat label="取消" v-close-popup /><q-btn
        unelevated
        color="primary"
        label="保存"
        @click="save"
      />
    </div>
  </q-card>
</template>
<script>
import draggable from "vuedraggable";
import {
  createConfig,
  matchModel,
  providers,
  providerOf,
  readConfigs,
  saveConfigs,
  supportsUTools,
} from "js/ai/modelConfig";
import { getUniqueId } from "js/common/uuid";
import mcpDefaults from "../../../../plugin/lib/mcpDefaults.json";
import ModelIcon from "./ModelIcon.vue";
import ModelForm from "./ModelForm.vue";
import AgentPermissions from "./AgentPermissions.vue";
import ImageModelForm from "./ImageModelForm.vue";
import { readIconConfig, saveIconConfig } from "js/commandIcon";
import { resolveImageConfig } from "js/commandIcon/providers";
export default {
  components: { draggable, ModelIcon, ModelForm, ImageModelForm, AgentPermissions },
  props: { initialPage: String, initialProvider: String, selectedId: [String, Number] },
  emits: ["save"],
  data() {
    const configs = readConfigs().map((c) => ({
      ...c,
      id: c.id || getUniqueId(),
    }));
    return {
      configs,
      providers,
      supportsUTools,
      image: readIconConfig(),
      page: this.initialPage ||
        configs.find((c) => c.id === this.selectedId)?.id ||
        configs[0]?.id ||
        "add",
      permissions: {
        ...mcpDefaults,
        ...this.$root.nativeProfile.mcpPermissions,
      },
      error: "",
    };
  },
  computed: {
    index() {
      return this.configs.findIndex((c) => c.id === this.page);
    },
  },
  mounted() {
    if (this.initialProvider) this.add(this.initialProvider);
  },
  methods: {
    providerOf,
    valid(c) {
      return c.model && (c.apiType === "utools" || c.apiUrl);
    },
    add(type) {
      const c = createConfig(type);
      this.configs.push(c);
      this.page = c.id;
      this.error = "";
    },
    remove() {
      this.configs.splice(this.index, 1);
      this.page = this.configs[0]?.id || "add";
      this.error = "";
    },
    save() {
      const configs = this.configs.map((c) => ({
        ...c,
        name: c.name?.trim() || c.model,
      }));
      for (const [i, c] of configs.entries()) {
        if (!this.valid(c) || matchModel(configs.slice(0, i), c)) {
          this.page = c.id;
          this.error = !this.valid(c)
            ? "请补全模型信息，或移除未配置的模型"
            : "该模型已存在，请移除重复项";
          return;
        }
      }
      try {
        if (this.image.provider) resolveImageConfig(this.image);
        saveIconConfig(this.image);
      } catch (e) {
        this.page = "image";
        this.error = e.message;
        return;
      }
      saveConfigs(configs);
      this.$root.nativeProfile.mcpPermissions = { ...this.permissions };
      this.$root.saveProfile();
      this.$emit("save", configs[this.index]);
    },
  },
};
</script>
<style scoped>
.config {
  width: 680px;
  max-width: 94vw !important;
  border-radius: 16px;
  font-size: 14px;
  background: var(--utools-bg-color);
}
.layout {
  display: grid;
  grid-template-columns: 30% minmax(0, 1fr);
  height: min(365px, calc(100vh - 160px));
}
aside,
main {
  min-height: 0;
  overflow: auto;
}
aside {
  display: flex;
  flex-direction: column;
  padding: 10px;
  background: color-mix(in srgb, currentColor 4%, transparent);
  border-right: 1px solid var(--border-color);
}
main {
  padding: 20px;
}
.nav,
.entry {
  font-size: 13px;
  border-radius: 8px;
  min-height: 36px;
}
.nav :deep(i) {
  font-size: 18px;
  margin-right: 7px;
}
.entries {
  flex: 1;
  overflow: auto;
}
.entry {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  background: none;
  color: inherit;
  border: 0;
  padding: 6px;
}
.drag {
  cursor: grab;
  opacity: 0.5;
}
.entry:hover,
.service:hover {
  background: var(--transparent-bg-color);
}
.selected {
  background: color-mix(in srgb, var(--q-primary) 16%, transparent);
  font-weight: 600;
}
.caption {
  padding: 14px 10px 6px;
  font-size: 12px;
  opacity: 0.64;
}
.service {
  border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  border-radius: 11px;
  margin-top: 10px;
  padding: 13px;
}
.service :deep(.q-item__section--avatar) {
  min-width: 40px;
}
</style>
