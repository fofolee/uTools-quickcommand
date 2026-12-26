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
            :model-value="!!modelValue.features.mainPush"
            @update:model-value="handleMainPushChange"
          />
        </div>
        <div class="muted">
          开启后在 uTools 主搜索框直接运行，输出将切换为纯文本。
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
import { resolveTriggers, outputRestriction } from "js/commandRules";
import outputTypes from "js/options/outputTypes";
import platformTypes from "js/options/platformTypes";
import CheckGroup from "components/composer/common/CheckGroup.vue";
import MatchRuleEditor from "./MatchRuleEditor.vue";
import MatchRuleJson from "./MatchRuleJson.vue";
import { useCommandManager } from "js/commandManager";

export default {
  components: { CheckGroup, MatchRuleEditor, MatchRuleJson },
  props: {
    modelValue: { type: Object, required: true },
    initialSection: { type: String, required: true },
    sections: { type: Array, required: true },
  },
  emits: ["update:modelValue"],
  data() {
    return {
      commandManager: useCommandManager(),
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
    hasTriggers() {
      return !resolveTriggers(this.modelValue.features).triggerByName;
    },
    outputOptions() {
      const { features, program } = this.modelValue;
      return Object.values(outputTypes).map((opt) => ({
        ...opt,
        reason: outputRestriction(program, features.mainPush, opt.name),
      }));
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
    handleMainPushChange(mainPush) {
      this.updateFeatures({ mainPush });
    },
    handlePlatformChange(platform) {
      if (platform.length) this.updateFeatures({ platform });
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
</style>
