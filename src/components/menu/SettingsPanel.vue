<template>
  <q-card class="settings-panel" :class="{ compact }">
    <div class="panel-head row items-center no-wrap">
      <q-icon :name="icon" color="primary" :size="compact ? '20px' : '21px'" />
      <strong>{{ title }}</strong>
      <q-space />
      <q-btn
        round
        flat
        dense
        :size="compact ? 'sm' : undefined"
        icon="close"
        :aria-label="'关闭' + title"
        v-close-popup
      />
    </div>
    <div class="panel-body"><slot /></div>
    <slot name="footer" />
  </q-card>
</template>
<script setup>
defineProps({ title: String, icon: String, compact: Boolean });
</script>
<style scoped>
.settings-panel {
  width: 560px;
  border-radius: 18px;
  display: flex;
  flex-direction: column;
  flex-wrap: nowrap;
  --wash: color-mix(in srgb, currentColor 5%, transparent);
  background: var(--utools-bg-color);
  font-size: 13px;
}
.panel-head {
  padding: 14px 18px;
  gap: 10px;
  font-size: 16px;
  border-bottom: 1px solid var(--wash);
}
.panel-body {
  padding: 20px 22px;
  overflow: auto;
}
.panel-body :deep(h3) {
  font-size: 14px;
  line-height: 22px;
  margin: 0;
  font-weight: 600;
}
.panel-body :deep(p) {
  font-size: 12px;
  line-height: 1.65;
  opacity: 0.72;
  margin: 4px 0 12px;
}
.settings-panel:not(.compact) .panel-body :deep(.q-field__control) {
  border-radius: 10px;
}
.panel-body :deep(.q-field) {
  font-size: 13px;
}
.settings-panel.compact {
  --line: color-mix(in srgb, currentColor 9%, transparent);
  max-width: 94vw !important;
  max-height: min(86vh, calc(100vh - 48px));
  overflow: hidden;
}
.compact .panel-head {
  flex: none;
  padding: 10px 14px;
  font-size: 15px;
  border-color: var(--line);
}
.compact .panel-body {
  padding: var(--panel-padding, 12px 14px);
}
.compact .panel-body :deep(h3) {
  font-size: 13px;
  line-height: 20px;
}
.compact .panel-body :deep(p) {
  margin: 3px 0 8px;
  line-height: 1.5;
}
.compact .panel-body :deep(.q-field__label) {
  font-size: 13px;
}
</style>
