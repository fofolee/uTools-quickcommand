<template>
  <div class="stack ai-settings">
    <div class="line">
      <b>模型</b>
      <q-space />
      <button
        v-if="args.configInput"
        class="jump"
        @click="update({ configInput: null })"
      >
        选择模型
      </button>
      <VariableMenu
        v-else-if="upstream.length"
        label="引用配置"
        :ports="upstream"
        @select="selectConfig"
      />
    </div>
    <VariableInput
      v-if="args.configInput"
      label="模型配置"
      :model-value="args.configInput"
      @update:model-value="update({ configInput: $event })"
    />
    <ModelPicker
      v-else
      embedded
      :model-value="args.apiConfig || {}"
      @update:model-value="update({ apiConfig: $event })"
    />

    <div class="line">
      <b>角色预设</b><q-space />
      <Picker
        label="角色预设"
        icon="person_outline"
        :options="roles"
        :model-value="content.role || ''"
        placeholder="自定义角色"
        @update:model-value="change({ role: $event })"
      />
    </div>
    <VariableInput
      multiline
      label="系统提示词"
      placeholder="可选，补充角色、任务规则和输出格式"
      :model-value="content.system"
      @update:model-value="change({ system: $event })"
    />
    <VariableInput
      multiline
      label="用户提示词"
      placeholder="输入问题，或插入上游结果"
      :model-value="content.prompt"
      @update:model-value="change({ prompt: $event })"
    />
    <div class="line">
      <q-icon name="image" /><b>视觉</b><q-space />
      <q-toggle
        dense
        size="sm"
        aria-label="视觉"
        :model-value="!!content.images"
        @update:model-value="
          change({ images: $event ? [newVarInputVal()] : undefined })
        "
      />
    </div>
    <template v-if="content.images">
      <small
        >请选择支持视觉的模型。可引用图片 Data
        URL，或选择本地图片随命令保存。最多 4 张。</small
      >
      <div v-for="(item, i) in content.images" :key="i" class="picture">
        <img
          v-if="
            item.isString &&
            /^data:image\/(jpeg|png|webp);base64,/.test(item.value)
          "
          :src="item.value"
          :alt="'图片 ' + (i + 1)"
        />
        <VariableInput
          v-else
          :label="'图片 ' + (i + 1)"
          placeholder="PNG、JPEG 或 WebP Data URL"
          :model-value="item"
          @update:model-value="setImage(i, $event)"
        />
        <div class="line">
          <button class="jump" :disabled="busy" @click="$refs.files[i].click()">
            选择图片
          </button>
          <input
            ref="files"
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp"
            @change="upload(i, $event)"
          />
          <q-space />
          <button class="jump" @click="remove(i)">移除</button>
        </div>
      </div>
      <small v-if="error" class="danger">{{ error }}</small>
      <button
        v-if="content.images.length < 4"
        class="jump"
        @click="change({ images: [...content.images, newVarInputVal()] })"
      >
        <q-icon name="add" />添加图片
      </button>
    </template>
    <div class="line">
      <b>流式显示进度</b><q-space />
      <q-toggle
        dense
        size="sm"
        aria-label="流式显示进度"
        :model-value="args.options?.showProcessBar !== false"
        @update:model-value="
          update({ options: { ...args.options, showProcessBar: $event } })
        "
      />
    </div>
    <small
      >进度窗实时显示回复。完成后，下游可引用 result 获取全文，或用 success 和
      error 处理失败。</small
    >
  </div>
</template>
<script>
import { aiForm, aiCode } from "js/composer/core/askAI";
export function createForm() {
  return {
    defaultArgvs: aiForm(),
    generateCode: (args) => aiCode(aiForm(args)),
  };
}
</script>
<script setup>
import { computed, inject, ref } from "vue";
import VariableMenu from "../canvas/VariableMenu.vue";
import Picker from "../canvas/Picker.vue";
import VariableInput from "../common/VariableInput.vue";
import ModelPicker from "components/ai/models/ModelPicker.vue";
import { prepareImage } from "js/ai/chatAttachments";
import { print, value } from "js/composer/core/ast";
import { newVarInputVal } from "js/composer/varInputValManager";
import { roles } from "js/composer/core/askAI";

const props = defineProps({ modelValue: Object });
const emit = defineEmits(["update:modelValue"]);
const upstream = inject("upstream", ref([]));
const args = computed(() =>
  aiForm(props.modelValue.argvs, props.modelValue.code)
);
const content = computed(() => args.value.content);
const busy = ref(false),
  error = ref("");
function update(patch) {
  const argvs = { ...args.value, ...patch };
  emit("update:modelValue", {
    ...props.modelValue,
    argvs,
    code: aiCode(argvs),
    summary: "问AI：" + argvs.content.prompt.value,
  });
}
function change(patch) {
  const next = { ...content.value, ...patch };
  if (!next.images) delete next.images;
  update({ content: next });
}
function selectConfig(binding) {
  const ports = new Map(upstream.value.map((p) => [p.id, p]));
  update({
    apiConfig: {},
    configInput: {
      ...newVarInputVal("var", print(value(binding, ports))),
      binding,
    },
  });
}
function setImage(i, item) {
  const images = [...content.value.images];
  images[i] = item;
  change({ images });
}
function remove(i) {
  const images = content.value.images.filter((_, index) => index !== i);
  error.value = "";
  change({ images: images.length ? images : undefined });
}
async function upload(i, event) {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  const item = content.value.images[i];
  busy.value = true;
  error.value = "";
  try {
    const url = await prepareImage(file);
    if (content.value.images?.[i] === item)
      setImage(i, newVarInputVal("str", url));
  } catch {
    error.value = "图片读取失败，请选择 16 MB 以内的有效图片";
  } finally {
    busy.value = false;
  }
}
</script>
<style scoped>
.ai-settings > .line > .pick {
  width: 65%;
}
.ai-settings > .line > b {
  white-space: nowrap;
}
.ai-settings > .model-picker {
  max-width: 100%;
  border: 1px solid var(--edge);
  border-radius: 8px;
  padding: 4px;
}
.ai-settings :deep(.trigger) {
  width: 100%;
}
.ai-settings :deep(textarea) {
  resize: vertical;
}
.picture {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.picture img {
  max-width: 100%;
  max-height: 100px;
  border-radius: 6px;
}
.picture input[hidden] {
  display: none;
}
</style>
