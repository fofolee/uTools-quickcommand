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
        <div class="trigger">
          <q-icon :name="triggerIcon" size="14px" />
          <span class="ellipsis">{{ trigger }}</span>
          <b v-if="rules.length > 1">+{{ rules.length - 1 }}</b>
        </div>
      </div>
    </div>
    <div v-if="!mini" class="details" :class="{ concealed: menuOpen }">
      <span class="platforms ellipsis">{{ platform }}</span>
      <span class="program ellipsis">{{ program }}</span>
    </div>
    <q-tooltip :delay="550" style="max-width: 360px; overflow-wrap: anywhere">
      {{ name }} · {{ isWidget ? "点击编辑" : mini ? "点击运行" : "点击编辑" }}
      <div v-if="isWidget">
        桌面组件 · {{ commandInfo.widget.alwaysOnTop ? "置顶窗口" : "普通窗口" }} · {{ commandInfo.widget.width }}×{{ commandInfo.widget.height }}
      </div>
      <div v-else v-for="(rule, i) in rules" :key="i">{{ describe(rule) }}</div>
      <div>{{ platform }} · {{ program }}</div>
    </q-tooltip>
  </q-card>
</template>
<script setup>
import { computed } from "vue";
import programs from "js/options/programs";
import types from "js/options/commandTypes";
import platforms from "js/options/platformTypes";
import { textDisplayRules } from "js/options/textDisplayRules";
import { isWidgetCommand } from "js/commandRules";
const props = defineProps({
  commandInfo: Object,
  menuOpen: Boolean,
  cardStyleCode: Number,
  isActivated: Boolean,
});
defineEmits(["click"]);
const features = computed(() => props.commandInfo.features);
const isWidget = computed(() => isWidgetCommand(props.commandInfo));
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
  return !list.length || list.length === 3
    ? "全平台"
    : list.map((k) => platforms[k]?.label || k).join(" / ");
});
const triggerIcon = computed(() => {
  if (isWidget.value) return "web_asset";
  const type = rules.value[0]?.type || "key";
  return { key: "keyboard", over: "text_fields" }[type] || types[type]?.icon;
});
function describe(rule) {
  if (typeof rule === "string")
    return rule === name.value ? "输入命令名" : "输入「" + rule + "」";
  const detail = textDisplayRules[rule.type]?.(rule, true);
  return (
    {
      over: "选中文本",
      img: "复制图片",
      regex: "匹配正则 " + detail,
      window: "在 " + detail + " 中使用",
      files: "选择 " + detail,
    }[rule.type] ||
    detail ||
    "输入命令名"
  );
}
const trigger = computed(() => {
  if (isWidget.value) {
    return props.commandInfo.widget.alwaysOnTop ? "桌面组件 · 置顶" : "桌面组件";
  }
  const rule = rules.value[0];
  if (rule?.type === "window" && rule.match.app.length > 1)
    return rule.match.app[0] + " 等 " + rule.match.app.length + " 个应用";
  return describe(rule || name.value);
});
</script>
<style scoped>
.command {
  contain: inline-size;
  height: 102px;
  padding: 12px 14px;
  border-radius: 12px;
  cursor: pointer;
  user-select: none;
  border: 1px solid color-mix(in srgb, currentColor 6%, transparent);
  background: rgba(255, 255, 255, 0.62);
  box-shadow: 0 2px 6px #171d3210;
  transition: border-color 0.18s, box-shadow 0.18s;
}
.body--dark .command {
  background: rgba(255, 255, 255, 0.045);
  box-shadow: 0 2px 6px #0002;
}
.card-wrapper:is(:hover, :focus-within) .command {
  border-color: var(--q-primary-opacity-40);
  box-shadow: 0 4px 12px #131a2a12;
}
/* 在卡片上单独叠色，避免玻璃背景和悬浮阴影覆盖定位提示。 */
.command::after,
.command[data-located]::before {
  content: "";
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  pointer-events: none;
}
.command::after {
  border: 2px solid color-mix(in srgb, var(--q-primary) 78%, transparent);
  background: color-mix(in srgb, var(--q-primary) 9%, transparent);
  opacity: 0;
  transition: opacity 0.35s;
}
.command[data-located]::after {
  opacity: 1;
}
@property --qc-locate-angle {
  syntax: "<angle>";
  inherits: false;
  initial-value: 0deg;
}
@media (prefers-reduced-motion: no-preference) {
  .command[data-located]::before {
    z-index: 1;
    padding: 2px;
    background: conic-gradient(
      from var(--qc-locate-angle),
      transparent 68%,
      var(--q-primary) 83%,
      #fff 95%,
      transparent
    );
    -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    -webkit-mask-composite: xor;
    animation: locate-shine 4s linear forwards;
  }
}
@keyframes locate-shine {
  0% { opacity: 0; }
  8%, 92% { opacity: 1; }
  100% { --qc-locate-angle: 2turn; opacity: 0; }
}
.identity,
.trigger,
.details {
  display: flex;
  align-items: center;
}
.identity {
  gap: 11px;
  padding-right: 37px;
}
.identity img {
  width: 39px;
  height: 39px;
  object-fit: contain;
  transition: transform 0.18s;
}
.card-wrapper:hover .identity img {
  transform: scale(1.06);
}
.title {
  min-width: 0;
}
strong {
  font-size: 15px;
  line-height: 22px;
  font-weight: 500;
}
strong :deep(strong) {
  color: var(--q-primary);
}
.trigger {
  margin-top: 4px;
  gap: 5px;
  font-size: 12px;
  line-height: 18px;
  color: color-mix(in srgb, currentColor 76%, transparent);
}
.details {
  position: absolute;
  bottom: 10px;
  right: 14px;
  max-width: calc(100% - 100px);
  height: 19px;
  gap: 7px;
  font-size: 12px;
  opacity: 0.68;
}
.platforms {
  padding-right: 7px;
  border-right: 1px solid color-mix(in srgb, currentColor 28%, transparent);
  line-height: 12px;
}
@media (prefers-reduced-motion: no-preference) {
  .details {
    transition: opacity 90ms ease 90ms;
  }
}
.card-wrapper:is(:hover, :focus-within) .details,
.command .details.concealed {
  opacity: 0;
  pointer-events: none;
  transition-delay: 0s;
}
.muted .identity,
.muted .details {
  opacity: 0.55;
  filter: grayscale(1);
}
.compact {
  padding: 12px 10px;
}
.compact .identity {
  gap: 7px;
}
.compact strong {
  font-size: 13px;
}
.compact .identity img {
  width: 30px;
  height: 30px;
}
.compact .platforms {
  display: none;
}
.mini {
  text-align: center;
  padding: 10px 6px;
  height: 112px;
}
.mini .identity {
  display: block;
  padding: 0;
}
.mini strong {
  font-size: 13px;
}
.mini .trigger {
  justify-content: center;
  margin: 5px auto 0;
}
</style>
