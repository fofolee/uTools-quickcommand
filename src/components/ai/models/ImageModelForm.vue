<template>
  <div class="image-form">
    <div class="row items-center">
      <strong>图标生成</strong><q-space />
      <q-toggle
        dense
        color="primary"
        :model-value="modelValue.auto"
        label="新建时匹配 Icons8"
        @update:model-value="patch({ auto: $event })"
      />
    </div>
    <small>AI 工作台和 MCP 新建命令未自带图标时，向 Icons8 发送搜索词（缺省用命令名）。以下模型仅用于手动生成和测试，可能计费。</small>
    <q-select
      outlined
      dense
      emit-value
      map-options
      label="手动生成方式"
      :options="options"
      :model-value="modelValue.provider"
      @update:model-value="select"
    />
    <template v-if="modelValue.provider">
      <q-input
        dense
        outlined
        label="生图接口完整地址"
        :model-value="modelValue.url"
        @update:model-value="patch({ url: $event, token: '' })"
      />
      <q-input
        type="password"
        autocomplete="off"
        dense
        outlined
        label="生图 API Key"
        :model-value="modelValue.token"
        @update:model-value="patch({ token: $event })"
      />
      <q-input
        dense
        outlined
        label="生图模型 ID"
        :model-value="modelValue.model"
        @update:model-value="patch({ model: $event })"
      >
        <template #prepend><ModelIcon :config="modelValue" /></template>
        <template #append
          ><q-btn
            flat
            dense
            size="sm"
            :disable="!modelValue.url || !modelValue.token?.trim()"
            label="获取列表"
            icon="expand_more"
            ><q-menu v-model="showList" style="width: 300px"
              ><ModelList
                :config="modelValue"
                :loader="listImageModels"
                @pick="
                  patch({ model: $event.id });
                  showList = false;
                " /></q-menu></q-btn
        ></template>
      </q-input>
    </template>
    <div v-else class="note">使用最近选择的对话模型生成图标。</div>
    <div class="row items-center q-gutter-x-sm">
      <q-btn
        flat
        dense
        color="primary"
        size="12px"
        icon="auto_awesome"
        label="测试生成"
        :loading="busy"
        @click="test"
      /><img v-if="icon" :src="icon" width="36" /><small class="col">{{
        message
      }}</small>
    </div>
  </div>
</template>
<script setup>
import ModelIcon from "./ModelIcon.vue";
import { ref } from "vue";
import { providers, switchImageProvider } from "js/commandIcon/providers";
import { listImageModels } from "js/commandIcon/modelList";
import { generateIcon } from "js/commandIcon";
import ModelList from "./ModelList.vue";
const props = defineProps({ modelValue: Object, configs: Array });
const emit = defineEmits(["update:modelValue"]);
const options = [
  { label: "对话模型 · SVG", value: "" },
  ...Object.entries(providers).map(([value, p]) => ({ value, label: p.label })),
];
const showList = ref(false),
  busy = ref(false),
  icon = ref(""),
  message = ref("");
function patch(data) {
  icon.value = message.value = "";
  emit("update:modelValue", { ...props.modelValue, ...data });
}
function select(provider) {
  patch(switchImageProvider(props.modelValue, provider));
}
async function test() {
  busy.value = true;
  icon.value = "";
  try {
    const result = await generateIcon("网址二维码", {
      settings: props.modelValue,
      configs: props.configs,
      progress: (p) => (message.value = p),
    });
    icon.value = result.icon;
    message.value = result.note || "生成成功";
  } catch (e) {
    message.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<style scoped>
.image-form {
  display: grid;
  gap: 8px;
  grid-template-columns: minmax(0, 1fr);
}
strong {
  font-size: 14px;
}
small,
.note {
  opacity: 0.72;
  line-height: 1.5;
  font-size: 12px;
}
.note {
  background: color-mix(in srgb, var(--q-primary) 10%, transparent);
  padding: 9px 10px;
  border-radius: 8px;
}
</style>
