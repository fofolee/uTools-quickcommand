<template>
  <header class="editor-toolbar">
    <q-btn
      v-if="!isRunCodePage"
      flat
      round
      dense
      icon="arrow_back"
      @click="$emit('action', 'back')"
    >
      <q-tooltip>退出编辑器</q-tooltip>
    </q-btn>

    <q-select
      class="program-select"
      dense
      borderless
      options-dense
      emit-value
      map-options
      :model-value="currentCommand.program"
      :options="programOptions"
      @update:model-value="handleProgramChange"
    >
      <template #prepend>
        <q-avatar size="19px" square>
          <img :src="programs[currentCommand.program]?.icon" />
        </q-avatar>
      </template>
    </q-select>

    <div class="toolbar-divider" />

    <q-btn
      v-if="currentCommand.program === 'quickcommand'"
      flat
      dense
      icon="help_outline"
      label="文档"
      @click="showHelp"
    />
    <q-btn
      v-if="currentCommand.program === 'quickcommand'"
      flat
      dense
      icon="account_tree"
      label="编排"
      @click="$emit('action', 'show-composer')"
    />
    <q-btn
      v-if="!['quickcommand', 'html'].includes(currentCommand.program)"
      flat
      dense
      icon="tune"
      label="运行设置"
    >
      <q-menu class="runtime-menu">
        <q-list class="runtime-settings">
          <q-item
            v-for="(item, index) in Object.keys(currentCommand.customOptions)"
            :key="item"
            v-show="currentCommand.program === 'custom'"
          >
            <q-item-section>
              <q-input
                dense
                outlined
                :label="['解释器路径', '运行参数', '脚本后缀'][index]"
                :model-value="currentCommand.customOptions[item]"
                @update:model-value="
                  updateModelValue(`customOptions.${item}`, $event)
                "
              />
            </q-item-section>
          </q-item>
          <q-item>
            <q-item-section>
              <q-input
                dense
                outlined
                label="脚本参数"
                :model-value="currentCommand.scptarg"
                @update:model-value="updateModelValue('scptarg', $event)"
              />
            </q-item-section>
          </q-item>
          <q-item
            v-for="(item, index) in Object.keys(currentCommand.charset)"
            :key="item"
          >
            <q-item-section>
              <q-select
                dense
                outlined
                clearable
                emit-value
                map-options
                :label="['脚本编码', '输出编码'][index]"
                :model-value="currentCommand.charset[item]"
                :options="charsetOptions"
                @update:model-value="
                  updateModelValue(`charset.${item}`, $event)
                "
              />
            </q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>

    <q-space />

    <q-btn-dropdown flat dense icon="data_object" label="变量">
      <q-list class="variable-menu">
        <q-item
          v-for="item in Object.values(specialVars)"
          :key="item.label"
          clickable
          v-close-popup
          @click="handleSpecialVarClick(item)"
        >
          <q-item-section>
            <q-item-label>{{ item.label }}</q-item-label>
            <q-item-label caption>{{ item.desc }}</q-item-label>
          </q-item-section>
        </q-item>
      </q-list>
    </q-btn-dropdown>

    <q-btn
      class="run-action"
      unelevated
      dense
      color="primary"
      icon="play_arrow"
      :label="`运行 ${shortcutKey}B`"
      @click="$emit('action', 'run')"
    />
    <q-btn
      v-if="!isRunCodePage"
      class="save-action"
      unelevated
      dense
      :disable="!canCommandSave"
      :color="canCommandSave ? 'primary' : 'grey'"
      icon="save"
      :label="`保存 ${shortcutKey}S`"
      @click="$emit('action', 'save')"
    />

    <q-dialog v-model="showUserData">
      <UserData
        :show-insert-btn="true"
        @insert-text="
          insertSpecialVar($event);
          showUserData = false;
        "
      />
    </q-dialog>
  </header>
</template>

<script>
import UserData from "components/popup/UserData.vue";
import programs from "js/options/programs.js";
import specialVars from "js/options/specialVars.js";

export default {
  name: "EditorToolbar",
  components: { UserData },
  props: {
    modelValue: { type: Object, required: true },
    canCommandSave: { type: Boolean, default: true },
  },
  emits: ["update:modelValue", "action"],
  data() {
    return {
      programs,
      specialVars,
      showUserData: false,
      shortcutKey: window.utools.isMacOS() ? "⌘" : "⌃",
      charsetOptions: ["GBK", "utf8", "Big5"].map((value) => ({
        label: value,
        value,
      })),
    };
  },
  computed: {
    currentCommand() {
      return this.modelValue;
    },
    isRunCodePage() {
      return this.$route.name === "code";
    },
    programOptions() {
      return Object.values(this.programs).map((program) => ({
        label: program.name,
        value: program.name,
      }));
    },
  },
  methods: {
    handleProgramChange(program) {
      const command = window.lodashM.cloneDeep(this.currentCommand);
      command.program = program;
      if (program === "html") command.output = "html";
      else if (this.isRunCodePage) command.output = "text";
      const icon = command.features?.icon || "";
      if (!icon.startsWith("data:image")) {
        command.features.icon = this.programs[program].icon;
      }
      this.$emit("update:modelValue", command);
    },
    updateModelValue(path, value) {
      const command = window.lodashM.cloneDeep(this.currentCommand);
      const keys = path.split(".");
      const lastKey = keys.pop();
      const target = keys.reduce((object, key) => object[key], command);
      target[lastKey] = value;
      this.$emit("update:modelValue", command);
    },
    handleSpecialVarClick(item) {
      if (item.label === "{{usr:}}") this.showUserData = true;
      else this.insertSpecialVar(item.label);
    },
    insertSpecialVar(text) {
      if (text) this.$emit("action", "insert-text", `"${text}"`);
    },
    showHelp() {
      window.showUb.docs();
    },
  },
};
</script>

<style scoped>
.editor-toolbar {
  height: 38px;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 3px 6px;
  border-bottom: 1px solid var(--qc-editor-border);
  background: var(--qc-editor-surface);
}

.editor-toolbar :deep(.q-btn) {
  min-height: 30px;
  border-radius: 5px;
  padding: 0 8px;
  font-size: 11px;
}

.editor-toolbar :deep(.q-btn:not(.run-action):not(.save-action):hover) {
  background: var(--qc-editor-hover);
}

.program-select {
  width: 150px;
  min-width: 120px;
}

.program-select :deep(.q-field__control),
.program-select :deep(.q-field__native) {
  min-height: 30px;
  height: 30px;
}

.toolbar-divider {
  width: 1px;
  height: 20px;
  margin: 0 3px;
  background: var(--qc-editor-border);
}

.run-action,
.save-action {
  min-width: 88px;
}

.runtime-settings {
  width: 300px;
  padding: 6px;
}

.runtime-settings .q-item {
  min-height: 0;
  padding: 4px;
}

.variable-menu {
  width: min(360px, 90vw);
  max-height: 420px;
}

@media (max-width: 860px) {
  .editor-toolbar :deep(.q-btn .q-btn__content > span),
  .editor-toolbar :deep(.q-btn-dropdown .q-btn__content > span) {
    display: none;
  }

  .run-action,
  .save-action {
    min-width: 34px;
  }

  .program-select {
    width: 126px;
  }
}
</style>
