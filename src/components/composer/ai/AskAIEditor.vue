<template>
  <div>
    <div class="q-pt-sm">
      <div class="line q-mb-sm" v-if="upstream.length || argvs.configInput">
        <q-space /><button
          v-if="argvs.configInput"
          class="jump"
          @click="updateArgvs('configInput', null)"
        >
          选择模型
        </button>
        <VariableMenu
          v-else
          label="引用配置"
          :ports="upstream"
          @select="selectConfig"
        />
      </div>
      <VariableInput
        v-if="argvs.configInput"
        label="模型配置"
        :model-value="argvs.configInput"
        @update:modelValue="updateArgvs('configInput', $event)"
      />
      <ModelPicker
        v-else
        embedded
        :model-value="argvs.apiConfig"
        @update:modelValue="updateArgvs('apiConfig', $event)"
        class="q-mb-sm"
      />
      <ButtonGroup
        :model-value="argvs.content.role"
        @update:modelValue="updateArgvs('content.role', $event)"
        :options="roleOptions"
        height="26px"
        class="q-mb-sm"
      />
      <VariableInput
        :model-value="argvs.content.prompt"
        @update:modelValue="updateArgvs('content.prompt', $event)"
        label="提示词"
        type="textarea"
        autogrow
      />
    </div>
  </div>
</template>

<script>
import { defineComponent, inject } from "vue";
import VariableMenu from "../canvas/VariableMenu.vue";
import { print, value } from "js/composer/core/ast";
import ButtonGroup from "components/composer/common/ButtonGroup.vue";
import { newVarInputVal } from "js/composer/varInputValManager";
import VariableInput from "components/composer/common/VariableInput.vue";
import { stringifyArgv } from "js/composer/formatString";
import ModelPicker from "components/ai/models/ModelPicker.vue";
export default defineComponent({
  name: "AskAIEditor",
  setup() {
    return { upstream: inject("upstream", []) };
  },
  props: {
    modelValue: Object,
  },
  components: {
    VariableInput,
    VariableMenu,
    ButtonGroup,
    ModelPicker,
  },
  emits: ["update:modelValue"],
  data() {
    return {
      defaultArgvs: {
        content: {
          prompt: newVarInputVal("str"),
          role: "",
        },
        apiConfig: {},
      },
      roleOptions: [
        { label: "无", value: "" },
        { label: "翻译", value: "translate" },
        { label: "总结", value: "summarize" },
        { label: "润色", value: "polish" },
        { label: "扩写", value: "expand" },
        { label: "生成shell命令", value: "shell" },
      ],
    };
  },
  computed: {
    argvs() {
      return (
        this.modelValue.argvs || window.lodashM.cloneDeep(this.defaultArgvs)
      );
    },
  },
  methods: {
    selectConfig(binding) {
      const ports = new Map(this.upstream.map((p) => [p.id, p]));
      this.updateArgvs("configInput", {
        ...newVarInputVal("var", print(value(binding, ports))),
        binding,
      });
    },
    generateCode(argvs = this.argvs) {
      return `${this.modelValue.value}(${stringifyArgv(argvs.content)}, ${
        argvs.configInput
          ? stringifyArgv(argvs.configInput)
          : JSON.stringify(argvs.apiConfig)
      })`;
    },
    getSummary(argvs) {
      return "问AI：" + stringifyArgv(argvs.content.prompt);
    },
    updateArgvs(keyPath, newValue) {
      const newArgvs = { ...this.argvs };
      const keys = keyPath.split(".");
      const lastKey = keys.pop();
      const target = keys.reduce((obj, key) => obj[key], newArgvs);
      target[lastKey] = newValue;
      this.updateModelValue(newArgvs);
    },
    updateModelValue(argvs) {
      this.$emit("update:modelValue", {
        ...this.modelValue,
        summary: this.getSummary(argvs),
        argvs,
        code: this.generateCode(argvs),
      });
    },
  },
});
</script>

<style scoped>
.return-label {
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
