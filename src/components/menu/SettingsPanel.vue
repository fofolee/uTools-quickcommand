<template>
  <q-card class="settings-panel">
    <div class="panel-head row items-center no-wrap">
      <q-icon :name="icon" color="primary" size="21px" />
      <strong class="col">{{ title }}</strong>
      <q-btn
        round
        flat
        dense
        icon="close"
        :aria-label="'关闭' + title"
        v-close-popup
      />
    </div>
    <div class="panel-body"><slot /></div>
  </q-card>
</template>
<script setup>
defineProps({ title: String, icon: String });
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
.panel-body :deep(.q-field__control) {
  border-radius: 10px;
}
.panel-body :deep(.q-field) {
  font-size: 13px;
}
</style>
