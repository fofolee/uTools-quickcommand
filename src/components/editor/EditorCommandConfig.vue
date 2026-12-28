<template>
  <section class="editor-command-config">
    <header class="config-header">
      <div>
        <strong>命令设置</strong>
        <span>{{ activeSectionLabel }}</span>
      </div>
      <q-space />
      <q-btn
        v-if="closable"
        flat
        round
        dense
        size="sm"
        icon="close"
        @click="$emit('close')"
      />
    </header>

    <nav class="config-tabs">
      <q-btn
        v-for="section in sections"
        :key="section.value"
        flat
        dense
        no-caps
        :icon="section.icon"
        :label="section.label"
        :class="{ active: activeSection === section.value }"
        @click="activeSection = section.value"
      />
    </nav>

    <q-scroll-area class="config-scroll">
      <div v-if="activeSection === 'basic'" class="config-content">
        <button class="icon-picker-button" @click="showIconPicker = true">
          <q-img :src="currentCommand.features.icon" />
          <span><q-icon name="edit" />更换图标</span>
        </button>

        <label class="field-label">命令名称</label>
        <q-input
          dense
          outlined
          hide-bottom-space
          placeholder="给命令起一个清晰的名称"
          :model-value="currentCommand.features.explain"
          @update:model-value="updateValue('features.explain', $event)"
        />

        <label class="field-label">标签</label>
        <q-select
          dense
          outlined
          options-dense
          use-input
          use-chips
          multiple
          hide-dropdown-icon
          new-value-mode="add-unique"
          max-values="3"
          placeholder="输入标签后回车，最多 3 个"
          :model-value="currentCommand.tags"
          :options="availableTags"
          @update:model-value="updateValue('tags', $event)"
        />

        <label class="field-label">可用平台</label>
        <div class="choice-grid platform-grid">
          <button
            v-for="platform in Object.values(platformTypes)"
            :key="platform.name"
            :class="{
              'choice-button': true,
              selected: currentCommand.features.platform.includes(platform.name),
            }"
            @click="togglePlatform(platform.name)"
          >
            <img :src="platform.icon" />
            <span>{{ platform.label }}</span>
            <q-icon
              :name="
                currentCommand.features.platform.includes(platform.name)
                  ? 'check_circle'
                  : 'radio_button_unchecked'
              "
            />
          </button>
        </div>
      </div>

      <div v-else-if="activeSection === 'match'" class="config-content">
        <div class="section-toolbar">
          <div>
            <strong>匹配规则</strong>
            <span>{{ currentCommand.features.cmds.length }} 条</span>
          </div>
          <q-space />
          <q-btn
            flat
            round
            dense
            size="sm"
            icon="data_object"
            :color="showRuleJson ? 'primary' : 'grey-7'"
            @click="showRuleJson = !showRuleJson"
          >
            <q-tooltip>切换 JSON 编辑</q-tooltip>
          </q-btn>
          <q-btn flat dense no-caps icon="add" label="添加规则">
            <q-menu>
              <q-list dense>
                <q-item
                  v-for="type in ruleTypes"
                  :key="type.value"
                  clickable
                  v-close-popup
                  @click="addRule(type.value)"
                >
                  <q-item-section avatar>
                    <q-icon :name="type.icon" />
                  </q-item-section>
                  <q-item-section>{{ type.label }}</q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </q-btn>
        </div>

        <q-input
          v-if="showRuleJson"
          type="textarea"
          autogrow
          outlined
          class="rule-json"
          :model-value="JSON.stringify(currentCommand.features.cmds, null, 2)"
          @update:model-value="updateRulesFromJson"
        />

        <div v-else class="rule-list">
          <article
            v-for="(rule, index) in currentCommand.features.cmds"
            :key="index"
            class="rule-card"
          >
            <header>
              <q-icon :name="getRuleType(rule).icon" />
              <strong>{{ getRuleType(rule).label }}</strong>
              <span>#{{ index + 1 }}</span>
              <q-space />
              <q-btn
                flat
                round
                dense
                size="sm"
                icon="delete_outline"
                color="negative"
                @click="removeRule(index)"
              />
            </header>

            <q-input
              v-if="typeof rule === 'string'"
              dense
              outlined
              hide-bottom-space
              label="关键词"
              :model-value="rule"
              @update:model-value="updateKeyword(index, $event)"
            />
            <template v-else-if="rule.type === 'regex'">
              <q-input
                dense
                outlined
                hide-bottom-space
                label="匹配正则"
                :model-value="rule.match"
                @update:model-value="updateRule(index, 'match', $event)"
              />
              <div class="field-pair">
                <q-input
                  dense
                  outlined
                  type="number"
                  label="最小长度"
                  :model-value="rule.minLength"
                  @update:model-value="
                    updateRule(index, 'minLength', toOptionalNumber($event))
                  "
                />
                <q-input
                  dense
                  outlined
                  type="number"
                  label="最大长度"
                  :model-value="rule.maxLength"
                  @update:model-value="
                    updateRule(index, 'maxLength', toOptionalNumber($event))
                  "
                />
              </div>
            </template>
            <template v-else-if="rule.type === 'over'">
              <q-input
                dense
                outlined
                hide-bottom-space
                label="排除正则（可选）"
                :model-value="rule.exclude"
                @update:model-value="updateRule(index, 'exclude', $event)"
              />
            </template>
            <template v-else-if="rule.type === 'files'">
              <q-input
                dense
                outlined
                hide-bottom-space
                label="文件名正则（可选）"
                :model-value="rule.match"
                @update:model-value="updateRule(index, 'match', $event)"
              />
              <div class="segmented">
                <button
                  v-for="option in fileTypeOptions"
                  :key="option.value"
                  :class="{ active: (rule.fileType || 'file') === option.value }"
                  @click="updateRule(index, 'fileType', option.value)"
                >
                  {{ option.label }}
                </button>
              </div>
            </template>
            <template v-else-if="rule.type === 'window'">
              <q-input
                dense
                outlined
                hide-bottom-space
                label="应用名，逗号分隔"
                :model-value="rule.match?.app?.join(', ')"
                @update:model-value="updateWindowApps(index, $event)"
              />
              <q-input
                dense
                outlined
                hide-bottom-space
                label="窗口标题正则（可选）"
                :model-value="rule.match?.title"
                @update:model-value="
                  updateRule(index, 'match.title', $event)
                "
              />
            </template>
            <div v-else class="rule-hint">
              图片触发无需额外配置，脚本可通过进入数据读取图片。
            </div>
          </article>
        </div>
      </div>

      <div v-else class="config-content">
        <label class="field-label">结果输出方式</label>
        <div class="output-grid">
          <button
            v-for="output in outputOptions"
            :key="output.name"
            :disabled="output.disabled"
            :class="{
              'output-button': true,
              selected: currentCommand.output === output.name,
            }"
            @click="setOutput(output.name)"
          >
            <q-icon :name="output.icon" size="19px" />
            <span>{{ output.label }}</span>
            <q-icon
              v-if="currentCommand.output === output.name"
              name="check"
              class="selected-check"
            />
          </button>
        </div>

        <div class="push-card">
          <div class="push-icon"><q-icon name="search" size="20px" /></div>
          <div>
            <strong>搜索面板推送</strong>
            <span>直接在 uTools 主搜索框执行并返回纯文本结果</span>
          </div>
          <q-toggle
            color="primary"
            :model-value="currentCommand.features.mainPush"
            @update:model-value="setMainPush"
          />
        </div>
        <div
          v-if="currentCommand.features.mainPush"
          class="constraint-note"
        >
          <q-icon name="info_outline" />
          推送模式仅支持关键词、正则、所有文本匹配，并固定使用纯文本输出。
        </div>
      </div>
    </q-scroll-area>

    <q-dialog v-model="showIconPicker" position="left">
      <IconPicker
        ref="icon"
        @icon-changed="updateValue('features.icon', $event)"
      />
    </q-dialog>
  </section>
</template>

<script>
import IconPicker from "components/popup/IconPicker.vue";
import outputTypes from "js/options/outputTypes.js";
import platformTypes from "js/options/platformTypes.js";
import commandTypes from "js/options/commandTypes.js";
import { useCommandManager } from "js/commandManager.js";

export default {
  name: "EditorCommandConfig",
  components: { IconPicker },
  props: {
    modelValue: { type: Object, required: true },
    closable: { type: Boolean, default: true },
  },
  emits: ["update:modelValue", "close"],
  data() {
    return {
      commandManager: useCommandManager(),
      platformTypes,
      activeSection: "basic",
      showRuleJson: false,
      showIconPicker: false,
      sections: [
        { label: "基础", value: "basic", icon: "tune" },
        { label: "匹配", value: "match", icon: "rule" },
        { label: "输出", value: "output", icon: "output" },
      ],
      ruleTypes: Object.values(commandTypes).map((type) => ({
        label: type.label,
        value: type.name,
        icon: type.icon,
      })),
      fileTypeOptions: [
        { label: "文件", value: "file" },
        { label: "文件夹", value: "directory" },
      ],
    };
  },
  computed: {
    currentCommand() {
      return this.modelValue;
    },
    activeSectionLabel() {
      return this.sections.find((item) => item.value === this.activeSection)
        ?.label;
    },
    availableTags() {
      return this.commandManager.state.allQuickCommandTags.filter(
        (tag) => !["默认", "未分类", "搜索结果"].includes(tag)
      );
    },
    outputOptions() {
      return Object.values(outputTypes).map((output) => ({
        ...output,
        disabled:
          (this.currentCommand.features.mainPush && output.name !== "text") ||
          (this.currentCommand.program === "html" && output.name !== "html") ||
          (["quickcommand", "quickcomposer"].includes(
            this.currentCommand.program
          ) &&
            output.name === "terminal"),
      }));
    },
  },
  methods: {
    updateValue(path, value) {
      const command = window.lodashM.cloneDeep(this.currentCommand);
      const keys = path.split(".");
      const lastKey = keys.pop();
      const target = keys.reduce((object, key) => object[key], command);
      target[lastKey] = value;
      this.$emit("update:modelValue", command);
    },
    togglePlatform(platform) {
      const platforms = [...this.currentCommand.features.platform];
      const index = platforms.indexOf(platform);
      if (index >= 0) {
        if (platforms.length === 1) {
          window.quickcommand.showMessageBox("至少保留一个平台", "warning");
          return;
        }
        platforms.splice(index, 1);
      } else {
        platforms.push(platform);
      }
      this.updateValue("features.platform", platforms);
    },
    setOutput(output) {
      if (!this.outputOptions.find((item) => item.name === output)?.disabled) {
        this.updateValue("output", output);
      }
    },
    setMainPush(enabled) {
      if (
        enabled &&
        this.currentCommand.features.cmds.some(
          (rule) =>
            typeof rule !== "string" &&
            !["regex", "over"].includes(rule.type)
        )
      ) {
        window.quickcommand.showMessageBox(
          "搜索面板推送仅支持关键词、正则和所有文本规则",
          "warning"
        );
        return;
      }
      const command = window.lodashM.cloneDeep(this.currentCommand);
      command.features.mainPush = enabled;
      if (enabled) command.output = "text";
      this.$emit("update:modelValue", command);
    },
    getRuleType(rule) {
      const type = typeof rule === "string" ? "key" : rule.type;
      return (
        this.ruleTypes.find((item) => item.value === type) || this.ruleTypes[0]
      );
    },
    addRule(type) {
      const rules = window.lodashM.cloneDeep(
        this.currentCommand.features.cmds
      );
      const ruleMap = {
        key: "",
        regex: { type: "regex", match: "" },
        over: { type: "over", exclude: "" },
        files: { type: "files", match: "", fileType: "file" },
        window: { type: "window", match: { app: [], title: "" } },
        img: { type: "img" },
      };
      rules.push(ruleMap[type]);
      this.updateValue("features.cmds", rules);
    },
    removeRule(index) {
      const rules = [...this.currentCommand.features.cmds];
      rules.splice(index, 1);
      this.updateValue("features.cmds", rules);
    },
    updateKeyword(index, value) {
      const rules = window.lodashM.cloneDeep(
        this.currentCommand.features.cmds
      );
      rules[index] = value;
      this.updateValue("features.cmds", rules);
    },
    updateRule(index, path, value) {
      const rules = window.lodashM.cloneDeep(
        this.currentCommand.features.cmds
      );
      const keys = path.split(".");
      const lastKey = keys.pop();
      const target = keys.reduce((object, key) => object[key], rules[index]);
      target[lastKey] = value;
      this.updateValue("features.cmds", rules);
    },
    updateWindowApps(index, value) {
      const apps = String(value || "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      this.updateRule(index, "match.app", apps);
    },
    updateRulesFromJson(value) {
      try {
        const rules = JSON.parse(value);
        if (Array.isArray(rules)) this.updateValue("features.cmds", rules);
      } catch (_) {}
    },
    toOptionalNumber(value) {
      return value === "" || value == null ? undefined : Number(value);
    },
  },
};
</script>

<style scoped>
.editor-command-config {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--qc-editor-surface);
}

.config-header {
  height: 42px;
  flex: 0 0 42px;
  display: flex;
  align-items: center;
  padding: 0 8px 0 12px;
  border-bottom: 1px solid var(--qc-editor-border);
}

.config-header > div {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.config-header strong {
  font-size: 12px;
}

.config-header span {
  color: #858b96;
  font-size: 9px;
}

.config-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--qc-editor-border);
}

.config-tabs .q-btn {
  min-height: 30px;
  border-radius: 5px;
  color: #7d8490;
  font-size: 11px;
}

.config-tabs .q-btn.active {
  color: var(--q-primary);
  background: var(--q-primary-opacity-10);
}

.config-scroll {
  flex: 1;
  min-height: 0;
}

.config-content {
  padding: 12px;
}

.field-label {
  display: block;
  margin: 13px 0 6px;
  color: #737985;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.icon-picker-button {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border: 1px solid var(--qc-editor-border);
  border-radius: 7px;
  color: inherit;
  background: var(--qc-editor-surface-alt);
  cursor: pointer;
}

.icon-picker-button .q-img {
  width: 38px;
  height: 38px;
  border-radius: 7px;
}

.icon-picker-button span {
  display: flex;
  align-items: center;
  gap: 5px;
  color: #737985;
  font-size: 11px;
}

.choice-grid,
.output-grid {
  display: grid;
  gap: 6px;
}

.platform-grid {
  grid-template-columns: 1fr;
}

.choice-button,
.output-button {
  position: relative;
  min-height: 42px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 10px;
  border: 1px solid var(--qc-editor-border);
  border-radius: 7px;
  color: inherit;
  background: transparent;
  cursor: pointer;
  text-align: left;
}

.choice-button:hover,
.output-button:hover {
  background: var(--qc-editor-hover);
}

.choice-button.selected,
.output-button.selected {
  border-color: var(--q-primary);
  background: var(--q-primary-opacity-5);
}

.choice-button img {
  width: 20px;
  height: 20px;
}

.choice-button span,
.output-button span {
  flex: 1;
  font-size: 11px;
}

.section-toolbar,
.rule-card header,
.push-card {
  display: flex;
  align-items: center;
}

.section-toolbar {
  min-height: 34px;
  margin-bottom: 8px;
}

.section-toolbar > div {
  display: flex;
  flex-direction: column;
}

.section-toolbar strong {
  font-size: 12px;
}

.section-toolbar span {
  color: #858b96;
  font-size: 9px;
}

.rule-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rule-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px;
  border: 1px solid var(--qc-editor-border);
  border-radius: 7px;
  background: var(--qc-editor-surface-alt);
}

.rule-card header {
  gap: 6px;
  min-height: 24px;
}

.rule-card header strong {
  font-size: 11px;
}

.rule-card header span {
  color: #858b96;
  font-size: 9px;
}

.field-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.segmented {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
  padding: 3px;
  border-radius: 6px;
  background: var(--qc-editor-bg);
}

.segmented button {
  padding: 5px;
  border: 0;
  border-radius: 4px;
  color: inherit;
  background: transparent;
  cursor: pointer;
  font-size: 10px;
}

.segmented button.active {
  color: var(--q-primary);
  background: var(--qc-editor-surface);
}

.rule-hint,
.constraint-note {
  color: #858b96;
  font-size: 10px;
  line-height: 1.5;
}

.rule-json :deep(textarea) {
  min-height: 320px !important;
  font: 11px/1.5 "SFMono-Regular", Consolas, monospace;
}

.output-grid {
  grid-template-columns: 1fr 1fr;
}

.output-button:disabled {
  opacity: 0.32;
  cursor: not-allowed;
}

.selected-check {
  position: absolute;
  top: 5px;
  right: 5px;
  color: var(--q-primary);
}

.push-card {
  gap: 9px;
  margin-top: 16px;
  padding: 10px;
  border: 1px solid var(--qc-editor-border);
  border-radius: 7px;
  background: var(--qc-editor-surface-alt);
}

.push-card > div:nth-child(2) {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.push-card strong {
  font-size: 11px;
}

.push-card span {
  margin-top: 2px;
  color: #858b96;
  font-size: 9px;
  line-height: 1.35;
}

.push-icon {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  color: var(--q-primary);
  background: var(--q-primary-opacity-10);
}

.constraint-note {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  padding: 8px;
  border-radius: 6px;
  background: var(--q-primary-opacity-5);
}

@media (max-height: 620px) {
  .config-content {
    padding: 9px 10px;
  }

  .field-label {
    margin-top: 9px;
  }

  .choice-button,
  .output-button {
    min-height: 36px;
  }
}
</style>
