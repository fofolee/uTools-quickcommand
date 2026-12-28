<template>
  <div class="ubrowser-basic">
    <VariableInput
      v-model="url"
      label="网址"
      placeholder="https://example.com"
      icon="link"
    />
    <div class="timeout">
      <span><q-icon name="timer" size="17px" />加载超时</span>
      <NumberInput
        v-model="timeout"
        aria-label="加载超时"
        :min="0"
        :step="1000"
      /><small>毫秒</small>
    </div>
    <VariableInput
      v-model="userAgent"
      label="User-Agent"
      placeholder="默认浏览器标识"
      icon="devices"
      :options="{ items: userAgentOptions }"
    />
    <DictEditor
      v-model="otherHeaders"
      label="其他请求头"
      :options="{ optionKeys: commonHeaders }"
    />
  </div>
</template>
<script>
import VariableInput from "components/composer/common/VariableInput.vue";
import NumberInput from "components/composer/common/NumberInput.vue";
import DictEditor from "components/composer/common/DictEditor.vue";
import { userAgent, commonHeaders } from "js/options/httpOptions";
import { newVarInputVal } from "js/composer/varInputValManager";

export default {
  name: "UBrowserBasic",
  components: {
    VariableInput,
    NumberInput,
    DictEditor,
  },
  props: {
    modelValue: {
      type: Object,
      required: true,
    },
  },
  emits: ["update:model-value"],
  data() {
    return {
      selectedUA: null,
      userAgentOptions: userAgent,
      commonHeaders: commonHeaders,
    };
  },
  computed: {
    url: {
      get() {
        return this.modelValue.url || newVarInputVal("str", "");
      },
      set(value) {
        this.updateField("url", value);
      },
    },
    userAgent: {
      get() {
        return (
          this.modelValue.headers?.["User-Agent"] || newVarInputVal("str", "")
        );
      },
      set(value) {
        this.updateHeaders("User-Agent", value);
      },
    },
    timeout: {
      get() {
        return this.modelValue.timeout ?? 60000;
      },
      set(value) {
        this.updateField("timeout", value);
      },
    },
    otherHeaders: {
      get() {
        if (!this.modelValue.headers) return {};
        const standardHeaders = ["User-Agent"];
        return Object.entries(this.modelValue.headers)
          .filter(([key]) => !standardHeaders.includes(key))
          .reduce((acc, [key, value]) => {
            acc[key] = value;
            return acc;
          }, {});
      },
      set(value) {
        const userAgent = this.modelValue.headers?.["User-Agent"];
        const newHeaders = {
          ...(userAgent ? { "User-Agent": userAgent } : {}),
          ...value,
        };
        this.updateField("headers", newHeaders);
      },
    },
  },
  methods: {
    updateField(field, value) {
      this.$emit("update:model-value", {
        ...this.modelValue,
        [field]: value,
      });
    },
    updateHeaders(key, value) {
      const headers = {
        ...this.modelValue.headers,
        [key]: value,
      };
      this.updateField("headers", headers);
    },
    handleUAChange(value) {
      if (!value) return;
      this.updateHeaders("User-Agent", newVarInputVal("str", value));
      this.selectedUA = null;
    },
  },
};
</script>

<style scoped>
.ubrowser-basic {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  padding: 6px 1px;
}
.timeout {
  display: grid;
  grid-template-columns: 1fr minmax(110px, 40%) auto;
  align-items: center;
  gap: 10px;
}
.timeout span {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}
.timeout i {
  color: var(--blue, var(--q-primary));
}
</style>
