<template>
  <div class="stack locate">
    <div class="model">
      <div class="line">
        <q-icon name="visibility" size="17px" /><b>视觉模型</b><q-space />
        <ModelPicker
          embedded
          :model-value="{
            configId: inputs[3]?.value === '' ? undefined : inputs[3]?.value,
          }"
          @update:model-value="inputs[3] = literal($event.configId ?? '')"
        />
      </div>
      <small
        >运行时会将{{
          range === "image" ? "图片" : "所选范围的截图"
        }}发送给模型，请避开敏感信息。</small
      >
    </div>
    <Binding
      label="目标元素"
      v-model="inputs[0]"
      multiline
      placeholder="例如，右上角带放大镜图标的搜索框"
    />
    <div class="scope">
      <b>定位范围</b>
      <div class="ranges" role="group" aria-label="定位范围">
        <button
          v-for="opt in ranges"
          :key="opt.value"
          :aria-pressed="range === opt.value"
          @click="select(opt.value)"
        >
          <q-icon :name="icons[opt.value]" size="17px" /><span>{{
            opt.label
          }}</span>
          <q-icon
            v-if="range === opt.value"
            name="check"
            size="14px"
            class="mark"
          />
        </button>
      </div>
      <small v-if="range === 'window'"
        >请先激活目标窗口。仅识别主屏幕上的可见区域，遮挡内容也会入图。支持
        macOS 和 Windows。</small
      >
      <template v-if="range === 'region'">
        <div class="line">
          <small>以主屏幕左上角为原点</small><q-space />
          <button v-if="simple" class="jump" @click="advanced = !advanced">
            {{ advanced ? "坐标输入" : "JSON / 引用" }}
          </button>
        </div>
        <div v-if="simple && !advanced" class="coordinates">
          <label v-for="(label, key) in axes" :key="key">
            <span>{{ label }}</span>
            <input
              type="number"
              :aria-label="label"
              :min="key === 'width' || key === 'height' ? 1 : 0"
              :value="inputs[2].value[key]"
              @input="
                inputs[2] = literal({
                  ...inputs[2].value,
                  [key]: $event.target.valueAsNumber,
                })
              "
            />
          </label>
        </div>
        <Binding v-else v-model="inputs[2]" label="区域（左上角坐标和宽高）" />
      </template>
      <Binding
        v-if="range === 'image'"
        label="图片 Data URL"
        v-model="inputs[2]"
        placeholder="引用上游截图，支持 PNG、JPEG、WebP"
      />
    </div>
    <TargetAction
      :model-value="inputs[4]?.value"
      :disabled="range === 'image'"
      @update:model-value="inputs[4] = literal($event)"
    />
    <small v-if="range !== 'image' && clicks"
      >视觉模型可能误判，建议先用「移动」验证目标位置。</small
    >
    <small v-else
      >返回是否找到、中心坐标和元素区域。{{
        range === "image" ? "坐标相对于原图左上角。" : "未找到时不操作鼠标。"
      }}</small
    >
  </div>
</template>
<script setup>
import { computed, ref, watch } from "vue";
import ModelPicker from "components/ai/models/ModelPicker.vue";
import TargetAction from "../simulate/TargetAction.vue";
import { literal } from "js/composer/core/document";
import { lookup } from "js/composer/catalog";
import Binding from "./Binding.vue";
const props = defineProps({ draft: Object });
const inputs = computed(() => props.draft.inputs);
const ranges = lookup("quickcommand.locateAI").config[1].options;
const icons = {
  screen: "desktop_windows",
  window: "web_asset",
  region: "crop_free",
  image: "image",
};
const axes = { x: "起点 X", y: "起点 Y", width: "宽度", height: "高度" };
const advanced = ref(false);
const simple = computed(
  () =>
    inputs.value[2]?.type === "literal" &&
    Object.keys(axes).every(
      (k) => typeof inputs.value[2].value?.[k] === "number"
    )
);
const range = computed(() => inputs.value[1]?.value || "screen");
const clicks = computed(() =>
  ["click", "dblclick", "rightclick"].includes(inputs.value[4]?.value)
);
watch(
  () => props.draft.id,
  () => (advanced.value = false)
);
function select(key) {
  if (key === range.value) return;
  advanced.value = false;
  inputs.value[1] = literal(key);
  inputs.value[2] = literal(
    key === "region" ? { x: 0, y: 0, width: 600, height: 400 } : ""
  );
  if (key === "image") inputs.value[4] = literal("none");
}
</script>
<style scoped>
.model,
.scope {
  display: grid;
  gap: 8px;
}
.model {
  padding: 10px 12px;
  background: var(--soft);
  border-radius: 12px;
}
.model .q-icon {
  color: var(--blue);
}
.ranges,
.coordinates {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}
.ranges button {
  border: 1px solid var(--edge);
  padding: 9px 10px;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 7px;
  border-radius: 9px;
  background: var(--base);
  font-size: 13px;
}
.ranges button:hover {
  background: var(--soft);
}
.ranges button[aria-pressed="true"] {
  color: var(--blue);
  border-color: color-mix(in srgb, var(--blue) 55%, transparent);
  background: var(--wash);
}
.mark {
  margin-left: auto;
}
.coordinates label:not(.q-field) {
  display: flex;
  align-items: center;
  padding-left: 10px;
  background: var(--base);
  border: 1px solid var(--edge);
  border-radius: 8px;
  color: var(--sub);
  white-space: nowrap;
}
.coordinates label:focus-within {
  border-color: var(--blue);
}
.coordinates label input {
  min-width: 0;
  text-align: right;
  border: none;
  background: transparent;
  padding: 7px;
}
</style>
