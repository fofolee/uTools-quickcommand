<template>
  <q-btn
    flat
    no-caps
    class="ai-entry"
    :class="{ active }"
    :style="{
      width: tabBarWidth,
      height: $root.profile.denseTagBar ? '36px' : '48px',
    }"
    :aria-pressed="active"
    aria-label="AI 工作台"
    @click="$emit('open')"
  >
    <q-icon color="primary" name="auto_awesome" size="17px" /> AI
    <q-tooltip anchor="center right" self="center left" :offset="[8, 0]"
      >AI 工作台 · 创建、管理命令或询问用法</q-tooltip
    >
  </q-btn>
</template>
<script>
export default {
  props: { tabBarWidth: String, active: Boolean },
  emits: ["open"],
};
</script>
<style scoped>
.ai-entry {
  position: absolute;
  inset: 0 auto auto 0;
  padding: 0;
  z-index: 1;
  font-weight: 600;
  border-radius: 0;
}
.ai-entry i {
  margin-right: 4px;
}
.active {
  color: var(--q-primary);
  box-shadow: inset 2px 0 var(--q-primary);
}
.ai-entry::after {
  position: absolute;
  content: "";
  inset: auto 12px 0;
  height: 1px;
  background: color-mix(in srgb, currentColor 10%, transparent);
}
</style>
