<template>
  <q-card class="command-settings">
    <div class="row items-center q-px-lg q-pt-md">
      <div class="text-h6">命令设置</div>
      <span class="col ellipsis muted q-ml-md">{{
        modelValue.features.explain
      }}</span>
      <q-btn round flat dense icon="close" aria-label="关闭" v-close-popup />
    </div>
    <q-tabs
      v-model="tab"
      align="left"
      narrow-indicator
      active-color="primary"
      class="q-px-sm"
    >
      <q-tab
        v-for="item in sections"
        :key="item.id"
        :name="item.id"
        :label="item.label"
      />
    </q-tabs>
    <q-separator />
    <div class="settings-body scroll q-pa-lg">
      <section v-show="tab === 'trigger'">
        <div class="row items-center mode-bar q-mb-md">
          <strong>触发形式</strong>
          <q-space />
          <div class="mode-switch" role="group" aria-label="触发形式">
            <q-btn
              flat
              dense
              no-caps
              icon="qc_trigger"
              label="搜索与规则"
              :aria-pressed="!isWidget"
              @click="setWidgetMode(false)"
            />
            <span
              :tabindex="modelValue.program === 'quickcomposer' ? 0 : undefined"
            >
              <q-tooltip v-if="modelValue.program === 'quickcomposer'">
                可视化编排不支持桌面组件
              </q-tooltip>
              <q-btn
                flat
                dense
                no-caps
                icon="qc_widget"
                label="桌面组件"
                :disable="modelValue.program === 'quickcomposer'"
                :aria-pressed="isWidget"
                @click="setWidgetMode(true)"
              />
            </span>
          </div>
        </div>
        <WidgetSettings
          v-if="isWidget"
          :model-value="modelValue.widget"
          @update:model-value="updateCommand({ widget: $event })"
        />
        <template v-else>
          <div class="row items-center">
            <strong>匹配规则</strong>
            <q-btn
              flat
              dense
              round
              size="sm"
              icon="help_outline"
              aria-label="匹配规则帮助"
              @click="showHelp('#fa11f8c0')"
            />
            <q-space />
            <q-btn
              flat
              dense
              no-caps
              icon="data_object"
              :label="showMatchRuleJson ? '可视化编辑' : '编辑 JSON'"
              @click="showMatchRuleJson = !showMatchRuleJson"
            />
          </div>
          <p v-if="!showMatchRuleJson" class="muted">
            {{
              hasTriggers
                ? "仅按下方规则触发。清空规则后恢复按名称触发。"
                : "默认按名称触发，改名后自动更新。添加规则后仅按规则触发。"
            }}
          </p>
          <MatchRuleJson
            v-if="showMatchRuleJson"
            :features="modelValue.features"
            @update="updateFeatures({ cmds: $event })"
          />
          <MatchRuleEditor
            v-else
            :model-value="modelValue.features.cmds"
            @update:model-value="updateFeatures({ cmds: $event })"
          />
        </template>
      </section>
      <section v-show="tab === 'output'">
        <div class="row items-center">
          <strong>如何处理运行结果</strong>
          <q-btn
            flat
            dense
            round
            size="sm"
            icon="help_outline"
            aria-label="输出帮助"
            @click="showHelp('#aT67a')"
          />
        </div>
        <div class="outputs q-mt-sm">
          <div
            v-for="opt in outputOptions"
            :key="opt.name"
            :tabindex="opt.reason ? 0 : undefined"
            :aria-label="opt.reason || undefined"
          >
            <q-tooltip v-if="opt.reason" max-width="280px">{{
              opt.reason
            }}</q-tooltip>
            <q-btn
              class="full-width"
              flat
              no-caps
              align="left"
              :icon="opt.icon"
              :disable="!!opt.reason"
              :aria-pressed="modelValue.output === opt.name"
              @click="updateCommand({ output: opt.name })"
            >
              {{ opt.name === "html" ? "HTML 输出" : opt.label }}
              <q-space />
              <q-icon
                v-if="modelValue.output === opt.name"
                name="check_circle"
                size="16px"
                color="primary"
              />
            </q-btn>
          </div>
        </div>
        <q-separator class="q-my-md" />
        <div class="row items-center">
          <strong>搜索面板推送</strong>
          <q-btn
            flat
            dense
            round
            size="sm"
            icon="help_outline"
            aria-label="推送帮助"
            @click="showHelp('#YYcxD')"
          />
          <q-space />
          <q-toggle
            dense
            aria-label="搜索面板推送"
            :disable="isWidget"
            :model-value="!isWidget && !!modelValue.features.mainPush"
            @update:model-value="handleMainPushChange"
          />
        </div>
        <div class="muted">
          {{
            isWidget
              ? "桌面组件不支持搜索面板推送。"
              : "开启后在 uTools 主搜索框直接运行，输出将切换为纯文本。"
          }}
        </div>
      </section>
      <section v-show="tab === 'general'">
        <strong>标签</strong>
        <p class="muted">选择现有标签，或输入新标签后按回车。最多添加 3 个。</p>
        <q-select
          ref="commandTagRef"
          :model-value="modelValue.tags"
          @update:model-value="updateCommand({ tags: $event })"
          :options="allQuickCommandTags"
          dense
          options-dense
          outlined
          use-input
          use-chips
          multiple
          new-value-mode="add-unique"
          :max-values="3"
          @new-value="tagVerify"
          input-debounce="0"
          :placeholder="modelValue.tags?.length ? '' : '添加标签'"
          @blur="autoAddInputVal($event, $refs.commandTagRef)"
        />
        <q-separator class="q-my-lg" />
        <strong>运行平台</strong>
        <p class="muted">选择可以运行此命令的系统，至少保留一个。</p>
        <CheckGroup
          :model-value="modelValue.features.platform"
          :options="Object.values(platformTypes)"
          @update:model-value="handlePlatformChange"
          height="38px"
        />
        <q-separator class="q-my-lg" />
        <div class="row items-center">
          <strong>记录运行日志</strong>
          <q-space />
          <q-toggle
            dense
            aria-label="记录运行日志"
            :disable="!modelValue.features.code"
            :model-value="recordLogEnabled"
            @update:model-value="handleRecordLogChange"
          />
        </div>
        <div class="muted">
          {{
            modelValue.features.code
              ? "关闭后，此命令在本机运行时不会写入日志中心，仍正常显示输出与报错。"
              : "保存命令后可在本机单独禁用日志记录。"
          }}
        </div>
      </section>
    </div>
    <q-separator />
    <div class="row items-center q-px-lg q-py-sm">
      <span class="muted">设置将随命令一起保存</span>
      <q-space />
      <q-btn unelevated color="primary" label="完成" v-close-popup />
    </div>
  </q-card>
</template>
<script>
import {
  resolveTriggers,
  outputRestriction,
  isWidgetCommand,
  createDefaultWidget,
} from "js/commandRules";
import outputTypes from "js/options/outputTypes";
import platformTypes from "js/options/platformTypes";
import programs from "js/options/programs";
import CheckGroup from "components/composer/common/CheckGroup.vue";
import MatchRuleEditor from "./MatchRuleEditor.vue";
import MatchRuleJson from "./MatchRuleJson.vue";
import WidgetSettings from "./WidgetSettings.vue";
import { useCommandManager } from "js/commandManager";
import { useRunLogStore } from "js/runLogStore";

export default {
  components: { CheckGroup, MatchRuleEditor, MatchRuleJson, WidgetSettings },
  props: {
    modelValue: { type: Object, required: true },
    initialSection: { type: String, required: true },
    sections: { type: Array, required: true },
  },
  emits: ["update:modelValue"],
  data() {
    return {
      commandManager: useCommandManager(),
      logStore: useRunLogStore(),
      tab: this.initialSection,
      showMatchRuleJson: false,
      platformTypes,
    };
  },
  computed: {
    allQuickCommandTags() {
      return this.commandManager.state.allQuickCommandTags.filter(
        (tag) => !["默认", "未分类", "搜索结果"].includes(tag)
      );
    },
    isWidget() {
      return isWidgetCommand(this.modelValue);
    },
    hasTriggers() {
      return !resolveTriggers(this.modelValue.features, this.isWidget).triggerByName;
    },
    outputOptions() {
      const { features, program } = this.modelValue;
      return Object.values(outputTypes).map((opt) => ({
        ...opt,
        reason: outputRestriction(program, features.mainPush, opt.name, this.isWidget),
      }));
    },
    recordLogEnabled() {
      const code = this.modelValue.features.code;
      if (!code) return true;
      const list = this.$root.nativeProfile?.disabledLogCodes || [];
      return !list.includes(code);
    },
  },
  methods: {
    updateCommand(patch) {
      this.$emit("update:modelValue", { ...this.modelValue, ...patch });
    },
    updateFeatures(patch) {
      this.updateCommand({
        features: { ...this.modelValue.features, ...patch },
        ...(patch.mainPush && { output: "text" }),
      });
    },
    setWidgetMode(enabled) {
      if (enabled === this.isWidget) return;
      if (enabled) {
        if (this.modelValue.program === "quickcomposer") return;
        this.showMatchRuleJson = false;
        const icon = this.modelValue.features.icon || "";
        this.updateCommand({
          program: "html",
          output: "html",
          widget: createDefaultWidget(this.modelValue.widget),
          features: {
            ...this.modelValue.features,
            cmds: [],
            mainPush: false,
            icon: icon.startsWith("data:image") ? icon : programs.html.icon,
          },
        });
      } else {
        const next = { ...this.modelValue };
        delete next.widget;
        this.$emit("update:modelValue", next);
      }
    },
    handleMainPushChange(mainPush) {
      if (this.isWidget) return;
      this.updateFeatures({ mainPush });
    },
    handlePlatformChange(platform) {
      if (platform.length) this.updateFeatures({ platform });
    },
    handleRecordLogChange(enabled) {
      const code = this.modelValue.features.code;
      if (!code) return;
      this.logStore.setCommandLogDisabled(this.$root, code, !enabled);
    },
    tagVerify(val, done) {
      done(["默认", "未分类", "搜索结果"].includes(val) ? `_${val}_` : val);
    },
    autoAddInputVal(e, ref) {
      if (e.target.value) ref?.add(e.target.value, true);
    },
    showHelp(id) {
      window.showUb.help(id);
    },
  },
};
</script>

<style scoped>
.command-settings {
  width: 624px;
  max-width: 96vw;
  display: flex;
  flex-direction: column;
  border-radius: 15px;
}
.settings-body {
  height: 336px;
  min-height: 0;
}
.command-settings > :not(.settings-body) {
  flex-shrink: 0;
}
.command-settings .q-btn {
  font-size: 13px;
}
.command-settings .q-btn:not(.q-btn--round) {
  border-radius: 8px;
}
.muted {
  opacity: 0.68;
  font-size: 13px;
  line-height: 1.65;
}
p {
  margin: 5px 0 14px;
}
.outputs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}
.outputs .q-btn:disabled {
  pointer-events: none;
}
.outputs .q-btn {
  background: var(--transparent-bg-color);
  padding: 7px 12px;
}
.outputs .q-btn[aria-pressed="true"] {
  background: var(--q-primary-opacity-10);
  box-shadow: inset 0 0 0 1px var(--q-primary);
}
.outputs :deep(.q-icon:first-child) {
  margin-right: 8px;
  font-size: 18px;
  opacity: 0.8;
}
.mode-switch {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border-radius: 9px;
  background: var(--transparent-bg-color);
}
.mode-switch .q-btn {
  font-size: 12px;
  padding: 3px 10px;
}
.mode-switch .q-btn[aria-pressed="true"] {
  background: var(--q-primary-opacity-10);
  color: var(--q-primary);
  box-shadow: inset 0 0 0 1px var(--q-primary);
}
</style>
