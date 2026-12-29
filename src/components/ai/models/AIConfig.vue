<template>
  <SettingsPanel compact class="config" title="AI 设置" icon="auto_awesome">
    <div class="layout">
      <aside>
        <div class="caption row items-center">
          我的模型 <span class="count">{{ configs.length }}</span>
          <q-space />
          <q-btn
            dense
            flat
            round
            size="sm"
            icon="add"
            color="primary"
            aria-label="添加模型"
            :class="{ selected: page === 'add' }"
            @click="page = 'add'"
            ><q-tooltip>添加模型</q-tooltip></q-btn
          >
        </div>
        <draggable
          v-model="configs"
          item-key="id"
          handle=".drag"
          class="entries"
        >
          <template #item="{ element: c }">
            <button
              :title="c.name || c.model || providerOf(c.apiType)?.label"
              class="entry"
              :class="{ selected: page === c.id }"
              @click="page = c.id"
            >
              <q-icon class="drag" name="drag_indicator" size="16px" />
              <ModelIcon :config="c" />
              <span class="ellipsis">{{
                c.name || c.model || providerOf(c.apiType)?.label
              }}</span>
              <q-icon
                v-if="!valid(c)"
                name="edit"
                size="13px"
                class="q-ml-auto"
              />
            </button>
          </template>
        </draggable>
        <div class="divider" />
        <q-btn
          flat
          align="left"
          icon="palette"
          label="图标生成"
          class="nav"
          :class="{ selected: page === 'image' }"
          @click="page = 'image'"
        />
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
        <q-btn
          flat
          align="left"
          icon="storage"
          label="缓存管理"
          class="nav"
          :class="{ selected: page === 'cache' }"
          @click="page = 'cache'"
        />
      </aside>
      <main :key="page">
        <ImageModelForm
          v-if="page === 'image'"
          v-model="image"
          :configs="configs"
        />
        <AgentCache v-else-if="page === 'cache'" />
        <AgentPermissions
          v-else-if="page === 'permissions'"
          v-model="permissions"
        />
        <template v-else-if="page === 'add'">
          <strong>添加模型</strong>
          <p class="text-caption">
            选择接入方式，保存后可在工作台和编辑器间共用。
          </p>
          <q-item
            v-for="p in providers"
            :key="p.value"
            clickable
            dense
            class="service"
            :disable="p.value === 'utools' && !supportsUTools"
            @click="add(p.value)"
          >
            <q-item-section avatar
              ><q-icon size="20px" :name="p.icon" color="primary"
            /></q-item-section>
            <q-item-section
              ><q-item-label>{{ p.label }}</q-item-label
              ><q-item-label caption>{{ p.note }}</q-item-label></q-item-section
            >
            <q-icon name="chevron_right" size="16px" class="self-center" />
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
    <template #footer>
      <footer class="row items-center no-wrap">
        <span
          class="col"
          :class="error ? 'text-negative' : 'hint'"
          role="status"
        >
          {{ error || (configs.length > 1 ? "拖动左侧模型可调整顺序" : "") }}
        </span>
        <q-btn flat size="12px" label="取消" v-close-popup />
        <q-btn
          unelevated
          size="12px"
          color="primary"
          label="保存"
          @click="save"
        />
      </footer>
    </template>
  </SettingsPanel>
</template>
<script>
import SettingsPanel from "components/menu/SettingsPanel.vue";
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
const {
  normalizePermissions,
} = require("../../../../plugin/lib/ai/agentPermissions");
import ModelIcon from "./ModelIcon.vue";
import ModelForm from "./ModelForm.vue";
import AgentCache from "./AgentCache.vue";
import AgentPermissions from "./AgentPermissions.vue";
import ImageModelForm from "./ImageModelForm.vue";
import { readIconConfig, saveIconConfig } from "js/commandIcon";
import { resolveImageConfig } from "js/commandIcon/providers";
export default {
  components: {
    SettingsPanel,
    draggable,
    ModelIcon,
    ModelForm,
    ImageModelForm,
    AgentPermissions,
    AgentCache,
  },
  props: {
    initialPage: String,
    initialProvider: String,
    selectedId: [String, Number],
  },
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
      page:
        this.initialPage ||
        configs.find((c) => c.id === this.selectedId)?.id ||
        configs[0]?.id ||
        "add",
      permissions: normalizePermissions(
        this.$root.nativeProfile.mcpPermissions
      ),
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
      return (
        c.model &&
        (c.apiType === "utools" || c.apiUrl?.replace(/#$/, "").trim())
      );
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
        if (c.contextK == null || c.contextK === "") delete c.contextK;
        else {
          c.contextK = /^\d+$/.test(String(c.contextK).trim())
            ? Number(c.contextK)
            : NaN;
          if (
            !Number.isInteger(c.contextK) ||
            c.contextK < 4 ||
            c.contextK > 10000
          ) {
            this.page = c.id;
            this.error = "上下文窗口请填写 4 到 10000 的整数，或留空使用默认值";
            return;
          }
        }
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
.settings-panel.config {
  --panel-padding: 0;
  width: 660px;
}
.layout {
  display: grid;
  grid-template-columns: clamp(138px, 28%, 180px) minmax(0, 1fr);
  height: 306px;
  max-height: min(calc(86vh - 100px), calc(100vh - 148px));
}
aside,
main {
  min-height: 0;
  overflow: auto;
}
aside {
  display: flex;
  flex-direction: column;
  padding: 6px;
  background: color-mix(in srgb, currentColor 3%, transparent);
  border-right: 1px solid var(--line);
}
main {
  padding: 12px 14px;
}
.caption {
  flex: none;
  padding: 0 3px 5px 8px;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
}
.count {
  padding: 1px 7px;
  background: var(--wash);
  border-radius: 999px;
  font-size: 11px;
}
.nav,
.entry {
  flex: none;
  font-size: 12px;
  border-radius: 7px;
  min-height: 32px;
}
.nav {
  padding: 0 10px;
}
.nav :deep(i) {
  font-size: 17px;
  margin-right: 8px;
}
.entries {
  flex: 1 0 34px;
  overflow: auto;
}
.entry {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  background: none;
  color: inherit;
  border: 0;
  padding: 4px 6px;
}
.drag {
  cursor: grab;
  opacity: 0.5;
}
.entry:hover {
  background: var(--wash);
}
.selected,
.entry.selected {
  background: color-mix(in srgb, var(--q-primary) 13%, transparent);
  color: var(--q-primary);
  font-weight: 600;
}
.divider {
  border-top: 1px solid var(--line);
  margin: 6px 4px;
}
.service {
  border: 1px solid var(--line);
  border-radius: 8px;
  margin-top: 6px;
  padding: 8px 10px;
}
.service :deep(.q-item__section--avatar) {
  min-width: 32px;
  padding-right: 10px;
}
footer {
  flex: none;
  padding: 7px 12px 7px 14px;
  gap: 6px;
  border-top: 1px solid var(--line);
  font-size: 12px;
}
footer .q-btn {
  border-radius: 7px;
}
.hint {
  opacity: 0.65;
}
</style>
