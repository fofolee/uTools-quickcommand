<template>
  <q-card
    flat
    class="command"
    :class="{ mini, compact: cardStyleCode === 2, muted: !isActivated }"
    tabindex="0"
    role="button"
    :aria-label="(mini ? '运行' : '编辑') + name"
    @click="$emit('click')"
    @keydown.enter.prevent="$emit('click')"
    @keydown.space.prevent="$emit('click')"
  >
    <div class="identity">
      <img :src="features.icon" alt="" draggable="false" />
      <div class="title">
        <strong class="ellipsis block" v-html="highlighted"></strong>
        <small class="ellipsis block" v-if="!mini"
          >{{ program }} · {{ platform }}</small
        >
      </div>
    </div>
    <div class="trigger ellipsis">
      <q-icon :name="type.icon" size="15px" />
      {{ trigger }}
      <span v-if="rules.length > 1">+{{ rules.length - 1 }}</span>
    </div>
    <q-tooltip :delay="600" class="text-no-wrap"
      >{{ name }} · {{ mini ? "点击运行" : "点击编辑" }}
      <div v-for="(rule, i) in rules" :key="i">
        {{ describe(rule) }}
      </div></q-tooltip
    >
  </q-card>
</template>
<script setup>
import { computed } from "vue";
import programs from "js/options/programs";
import types from "js/options/commandTypes";
import platforms from "js/options/platformTypes";
import { textDisplayRules } from "js/options/textDisplayRules";
const props = defineProps({
  commandInfo: Object,
  cardStyleCode: Number,
  isActivated: Boolean,
  isPlatformSupported: Boolean,
});
defineEmits(["click"]);
const features = computed(() => props.commandInfo.features);
const name = computed(() => features.value.explain.replace(/<[^>]+>/g, ""));
const highlighted = computed(() =>
  window.DOMPurify.sanitize(features.value.explain, {
    ALLOWED_TAGS: ["strong"],
    ALLOWED_ATTR: [],
  })
);
const rules = computed(() => features.value.cmds);
const mini = computed(() => props.cardStyleCode === 1);
const program = computed(() =>
  props.commandInfo.program === "quickcomposer"
    ? "可视化编排"
    : programs[props.commandInfo.program]?.name || props.commandInfo.program
);
const platform = computed(() => {
  const list = features.value.platform || [];
  if (!props.isPlatformSupported) return "当前系统不可用";
  return !list.length || list.length === 3
    ? "全平台"
    : list.map((k) => platforms[k]?.label || k).join(" / ");
});
const type = computed(() => types[rules.value[0]?.type] || types.key);
function describe(rule) {
  if (typeof rule === "string")
    return rule === name.value ? "按名称触发" : "输入「" + rule + "」";
  const detail = textDisplayRules[rule.type]?.(rule, true);
  return (
    {
      over: "选中文本后使用",
      img: "复制图片后使用",
      regex: "匹配正则 " + detail,
      window: "在 " + detail + " 中使用",
      files: "选择 " + detail,
    }[rule.type] ||
    detail ||
    "按名称触发"
  );
}
const trigger = computed(() => describe(rules.value[0] || name.value));
</script>
<style scoped>
.command {
  height: 124px;
  padding: 14px;
  border-radius: 15px;
  cursor: pointer;
  user-select: none;
  border: 1px solid color-mix(in srgb, currentColor 9%, transparent);
  background: color-mix(in srgb, var(--utools-bg-color) 65%, transparent);
  transition: border-color 0.18s, box-shadow 0.18s;
}
.command:hover,
.command:focus-visible {
  outline: none;
  border-color: color-mix(in srgb, var(--q-primary) 55%, transparent);
  box-shadow: 0 4px 14px #0000000d;
}
.identity {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-right: 40px;
}
.identity img {
  width: 36px;
  height: 36px;
  object-fit: contain;
}
.title {
  min-width: 0;
  line-height: 1.6;
}
.title strong {
  font-size: 14px;
  font-weight: 600;
}
.title :deep(strong strong) {
  color: var(--q-primary);
}
.title small,
.trigger {
  opacity: 0.7;
  font-size: 11px;
}
.trigger {
  margin-top: 16px;
  border-top: 1px solid color-mix(in srgb, currentColor 8%, transparent);
  line-height: 45px;
  padding-right: 116px;
  font-size: 12px;
}
.trigger i {
  margin-right: 4px;
}
.trigger span {
  color: var(--q-primary);
}
.muted .identity,
.muted .trigger {
  opacity: 0.52;
}
.compact {
  height: 143px;
  padding: 12px;
}
.compact img {
  width: 28px;
  height: 28px;
}
.compact .trigger,
.mini .trigger {
  margin-top: 7px;
  line-height: 26px;
  padding: 0;
  border: none;
}
.mini {
  height: 120px;
  text-align: center;
  padding: 13px 6px;
}
.mini .identity {
  display: block;
  padding: 0;
}
.mini .trigger {
  font-size: 11px;
  margin: 0;
}
</style>
