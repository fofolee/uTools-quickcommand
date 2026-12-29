<template>
  <div class="form">
    <div class="row items-center">
      <q-icon size="21px" color="primary" :name="provider.icon" />
      <strong class="q-ml-sm">{{ provider.label }}</strong>
      <q-space />
      <DeleteButton label="移除" title="移除模型" @click="$emit('remove')" />
    </div>
    <small>{{ provider.note }}</small>
    <template v-if="config.apiType !== 'utools'">
      <q-input
        outlined
        dense
        label="服务地址"
        :model-value="config.apiUrl"
        placeholder="https://api.openai.com/v1"
        @update:model-value="change('apiUrl', $event)"
      />
      <small>{{
        exact
          ? "将原样请求 # 前的完整对话地址，请手动填写模型 ID。"
          : "使用完整对话地址时，在末尾加 # 可跳过路径拼接。"
      }}</small>
      <q-input
        v-if="config.apiType === 'openai'"
        outlined
        dense
        label="API Key"
        :model-value="config.apiToken"
        autocomplete="off"
        :type="reveal ? 'text' : 'password'"
        @update:model-value="change('apiToken', $event)"
      >
        <template #append
          ><q-btn
            flat
            dense
            round
            size="sm"
            :icon="reveal ? 'visibility_off' : 'visibility'"
            aria-label="切换密钥可见性"
            @click="reveal = !reveal"
        /></template>
      </q-input>
      <q-input
        outlined
        dense
        label="模型 ID"
        :model-value="config.model"
        @update:model-value="change('model', $event)"
      >
        <template #prepend><ModelIcon :config="config" /></template>
        <template #append>
          <q-btn
            flat
            dense
            size="sm"
            label="获取列表"
            icon="expand_more"
            :disable="!config.apiUrl || exact"
          >
            <q-menu v-model="showList" style="width: 300px">
              <ModelList :config="config" @pick="pick" />
            </q-menu>
          </q-btn>
        </template>
      </q-input>
    </template>
    <q-input
      dense
      outlined
      label="显示名称（可选）"
      :placeholder="config.model"
      :model-value="config.name"
      @update:model-value="change('name', $event)"
    />
    <q-input
      outlined
      dense
      clearable
      type="text"
      inputmode="numeric"
      pattern="[0-9]*"
      label="Agent 上下文窗口（可选）"
      placeholder="默认 256"
      suffix="K tokens"
      :model-value="config.contextK"
      @update:model-value="emit('patch', { contextK: $event ?? '' })"
    >
      <template #append>
        <q-btn
          flat
          round
          dense
          size="sm"
          icon="expand_more"
          aria-label="选择上下文窗口"
        >
          <q-menu>
            <q-list dense>
              <q-item
                v-for="k in [8, 16, 32, 64, 128, 256, 512, 1000, 2000]"
                :key="k"
                clickable
                v-close-popup
                @click="emit('patch', { contextK: k })"
              >
                <q-item-section>{{
                  k >= 1000 ? k / 1000 + "M" : k + "K"
                }}</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </template>
    </q-input>
    <small
      >留空默认 256K，1M 填 1000。请按服务实际限制填写。约占用 80%
      时调用当前模型生成摘要，会消耗额外 tokens。</small
    >
    <small v-if="config.apiType === 'utools'"
      >仅管理发送给 uTools 的上下文，内部工具轮次由宿主管理。</small
    >
    <small v-if="config.apiType === 'ollama'"
      >填写后将同步设置 num_ctx，较大的窗口需要更多内存。</small
    >
    <ModelList
      v-if="config.apiType === 'utools' && supportsUTools"
      :config="config"
      @pick="pick"
    />
    <div v-else-if="config.apiType === 'utools'">
      当前 uTools 版本不支持模型列表
    </div>
  </div>
</template>
<script setup>
import DeleteButton from "components/common/DeleteButton.vue";
import ModelIcon from "./ModelIcon.vue";
import { computed, ref } from "vue";
import { providerOf, supportsUTools } from "js/ai/modelConfig";
import ModelList from "./ModelList.vue";
const props = defineProps({ config: Object });
const emit = defineEmits(["patch", "remove"]);
const exact = computed(() => props.config.apiUrl?.trim().endsWith("#"));
const provider = computed(() => providerOf(props.config.apiType));
const reveal = ref(false),
  showList = ref(false);
function change(key, value) {
  const next = { [key]: key === "name" ? value : value.trim() };
  if (key === "model" && props.config.name === props.config.model)
    next.name = "";
  emit("patch", next);
}
function pick({ id, label }) {
  const c = props.config;
  const custom = c.name && c.name !== c.model && c.apiType !== "utools";
  emit("patch", { model: id, name: custom ? c.name : label });
  showList.value = false;
}
</script>
<style scoped>
.form {
  display: grid;
  gap: 8px;
  grid-template-columns: minmax(0, 1fr);
}
strong {
  font-size: 14px;
}
small {
  opacity: 0.7;
  margin-top: -6px;
  font-size: 12px;
}
</style>
