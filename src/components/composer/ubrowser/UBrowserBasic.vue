<template>
  <div class="ubrowser-basic">
    <VariableInput
      v-model="url"
      label="网址"
      placeholder="https://example.com"
      icon="link"
    />
    <details>
      <summary>
        <q-icon name="tune" />加载与请求头
        <small
          v-if="
            modelValue.timeout != null ||
            Object.entries(modelValue.headers || {}).some(
              ([k, v]) => k && v?.value
            )
          "
          >已设置</small
        ><q-icon name="expand_more" />
      </summary>
      <div class="advanced">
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
    </details>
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
        const standardHeaders = ["User-Agent"];
        const entries = Object.entries(this.modelValue.headers || {})
          .filter(([key]) => !standardHeaders.includes(key))
          .reduce((acc, [key, value]) => {
            acc[key] = value;
            return acc;
          }, {});
        // 展示空行，避免打开节点就写入空请求头。
        return Object.keys(entries).length
          ? entries
          : { "": newVarInputVal("str") };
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
  },
};
</script>

<style scoped>
.ubrowser-basic {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
  padding: 6px 1px;
}
.advanced {
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  padding: 10px 0;
}
.advanced :deep(.dict-editor > .row) {
  display: grid;
  grid-template-columns: minmax(116px, 34%) minmax(0, 1fr) 26px;
  gap: 8px;
  align-items: end;
}
.advanced :deep(.dict-editor > .row > div) {
  min-width: 0;
  width: auto;
  padding: 0;
}
.advanced :deep(.btn-container) {
  width: 26px;
  height: 36px;
  padding: 0;
}
.advanced :deep(.btn-container .q-btn) {
  width: 26px;
  color: var(--blue);
  background: var(--wash);
  border-radius: 5px;
}
.advanced :deep(.btn-container .center-btn) {
  height: 30px;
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
