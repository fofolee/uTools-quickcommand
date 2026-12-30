<template>
  <div class="command-language">
    <q-select
      class="q-pl-xs"
      dense
      options-dense
      borderless
      square
      hide-bottom-space
      color="primary"
      transition-show="jump-down"
      transition-hide="jump-up"
      :model-value="currentCommand.program"
      :disable="isWidget"
      @update:model-value="handleProgramChange"
      :options="Object.keys(programs)"
    >
      <template v-slot:prepend>
        <img
          class="q-ml-sm"
          width="20"
          height="20"
          alt=""
          :src="programs[currentCommand.program]?.icon"
        />
        <q-tooltip>{{
          isWidget
            ? "桌面组件仅支持 HTML，如需切换语言请先在触发方式中关闭桌面组件"
            : "切换运行环境"
        }}</q-tooltip>
      </template>
      <template v-slot:option="scope">
        <q-item v-bind="scope.itemProps">
          <q-item-section avatar>
            <img
              width="24"
              height="24"
              alt=""
              :src="programs[scope.opt].icon"
            />
          </q-item-section>
          <q-item-section>
            <q-item-label v-html="scope.opt" />
          </q-item-section>
        </q-item>
      </template>
    </q-select>

    <q-space />

    <div
      class="language-tools"
      :class="{
        'quickcommand-tools': currentCommand.program === 'quickcommand',
      }"
    >
      <template v-if="currentCommand.program === 'quickcommand'">
        <q-btn
          v-for="(item, index) in ['qc_docs', 'qc_flow']"
          :key="index"
          dense
          flat
          class="settings-btn"
          :label="['文档', '可视化'][index]"
          :icon="item"
          @click="handleQuickCommandAction(index)"
        >
        </q-btn>
      </template>

      <template v-else-if="currentCommand.program !== 'html'">
        <q-btn
          flat
          dense
          no-caps
          icon="qc_environment"
          stretch
          label="环境"
          aria-label="环境配置"
          @click="showEnv = true"
        >
          <q-tooltip>本机环境配置 · PATH 与解释器</q-tooltip>
        </q-btn>
        <q-btn
          flat
          dense
          no-caps
          icon="tune"
          stretch
          label="设置"
          aria-label="脚本设置"
        >
          <q-tooltip>脚本参数与编码</q-tooltip>
          <q-menu
            v-model="isSettingsVisible"
            anchor="bottom right"
            self="top right"
            :offset="[0, 6]"
            class="script-options"
          >
            <div class="row items-center q-gutter-x-xs q-pa-sm">
              <q-icon name="tune" size="16px" color="primary" />
              <strong>脚本设置</strong>
            </div>
            <q-list dense>
              <!-- 自定义解释器 -->
              <q-item
                v-for="(item, index) in Object.keys(
                  currentCommand.customOptions
                )"
                :key="index"
                v-show="currentCommand.program === 'custom'"
              >
                <q-input
                  stack-label
                  autofocus
                  dense
                  outlined
                  class="full-width"
                  :label="
                    [
                      '解释器路径，如：/opt/python',
                      '运行参数，如：-u',
                      '脚本后缀，不含点，如：py',
                    ][index]
                  "
                  :model-value="currentCommand.customOptions[item]"
                  @update:model-value="
                    (val) => updateModelValue(`customOptions.${item}`, val)
                  "
                >
                  <template v-slot:prepend>
                    <q-icon name="code" />
                  </template>
                </q-input>
              </q-item>
              <!-- 脚本参数 -->
              <q-item>
                <q-input
                  dense
                  stack-label
                  outlined
                  label="脚本参数"
                  class="full-width"
                  :model-value="currentCommand.scptarg"
                  @update:model-value="updateModelValue('scptarg', $event)"
                >
                  <template v-slot:prepend>
                    <q-icon name="input" />
                  </template>
                </q-input>
              </q-item>
              <!-- 编码设置 -->
              <q-item
                v-for="(item, index) in Object.keys(currentCommand.charset)"
                :key="index"
              >
                <q-select
                  dense
                  outlined
                  stack-label
                  options-dense
                  clearable
                  class="full-width"
                  :label="['脚本编码', '输出编码'][index]"
                  :model-value="currentCommand.charset[item]"
                  @update:model-value="
                    (val) => updateModelValue(`charset.${item}`, val)
                  "
                  :options="['GBK', 'utf8', 'Big5']"
                  type="text"
                >
                  <template v-slot:prepend>
                    <q-icon :name="['format_size', 'output'][index]" />
                  </template>
                </q-select>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
        <q-dialog v-model="showEnv">
          <EnvConfigMenu />
        </q-dialog>
      </template>
    </div>
  </div>
</template>

<script>
import { outputRestriction, isWidgetCommand } from "js/commandRules";
import EnvConfigMenu from "components/menu/EnvConfigMenu.vue";
import programs from "js/options/programs.js";

export default {
  name: "CommandLanguage",
  components: { EnvConfigMenu },
  props: {
    modelValue: {
      type: Object,
      required: true,
    },
  },
  emits: ["update:modelValue", "action"],
  data() {
    return {
      programs,
      showEnv: false,
      isSettingsVisible: false,
    };
  },
  computed: {
    currentCommand() {
      return this.modelValue;
    },
    isRunCodePage() {
      return this.$route.name === "code";
    },
    isWidget() {
      return isWidgetCommand(this.currentCommand);
    },
  },
  methods: {
    handleProgramChange(newProgram) {
      const newCommand = { ...this.currentCommand };
      newCommand.program = newProgram;
      if (newProgram === "custom") {
        this.isSettingsVisible = true;
      }
      if (newProgram === "html" && !newCommand.features.mainPush) {
        newCommand.output = "html";
      } else if (
        this.isRunCodePage ||
        outputRestriction(
          newProgram,
          newCommand.features.mainPush,
          newCommand.output
        )
      ) {
        newCommand.output = "text";
      }
      const featuresIcon = this.currentCommand.features.icon || "";
      if (featuresIcon.slice(0, 10) !== "data:image") {
        newCommand.features.icon = this.programs[newProgram].icon;
      }
      this.$emit("update:modelValue", newCommand);
    },
    updateModelValue(keyPath, value) {
      const newModelValue = { ...this.modelValue };
      const keys = keyPath.split(".");
      const lastKey = keys.pop();
      const target = keys.reduce((obj, key) => obj[key], newModelValue);
      target[lastKey] = value;
      this.$emit("update:modelValue", newModelValue);
    },
    handleQuickCommandAction(index) {
      const actions = [
        () => this.showHelp(),
        () => this.$emit("action", "show-composer"),
      ];
      actions[index]();
    },
    showHelp() {
      window.showUb.docs();
    },
  },
};
</script>

<style scoped>
.command-language {
  flex: 1;
  min-width: 0;
  gap: 5px;
}

.command-language :deep(.q-field__control),
.command-language :deep(.q-field__control > *),
.command-language :deep(.q-field__native) {
  max-height: 30px;
  min-height: 30px;
}

.command-language {
  display: flex;
  align-items: center;
}
.command-language :deep(.q-select) {
  min-width: 0;
  background: var(--transparent-bg-color);
  border-radius: 7px;
  font-size: 13px;
}
.language-tools {
  display: flex;
  align-items: center;
  gap: 3px;
  flex: none;
  white-space: nowrap;
}
:global(.q-menu.script-options) {
  width: min(290px, 94vw);
  border-radius: 14px;
  padding: 4px 6px 9px;
  background: var(--utools-bg-color);
}
:global(.script-options .q-item) {
  padding: 4px 8px;
}
:global(.script-options .q-field__control) {
  border-radius: 9px;
}
@container editor-header (max-width: 400px) {
  .language-tools:not(.quickcommand-tools) :deep(.q-btn__content > .block) {
    display: none;
  }
  .language-tools :deep(.q-icon) {
    margin: 0;
  }
}
</style>
