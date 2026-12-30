<template>
  <q-btn
    flat
    dense
    class="delete-button"
    :class="{ labeled: label }"
    :aria-label="title || label"
  >
    <q-icon class="trash-icon" :name="bulk ? 'delete_sweep' : 'delete'" />
    <span v-if="label">{{ label }}</span>
    <q-tooltip v-if="title">{{ title }}</q-tooltip>
  </q-btn>
</template>

<script setup>
defineProps({ label: String, title: String, bulk: Boolean });
</script>

<style scoped>
.q-btn.delete-button {
  --danger: #c63742;
  color: color-mix(in srgb, var(--utools-font-color) 64%, transparent);
  min-height: 26px;
  min-width: 26px;
  padding: 0;
  border-radius: 7px;
  font-size: 12px;
  transition: color 150ms, background-color 150ms;
}
.body--dark .delete-button {
  --danger: #ff858c;
}
.delete-button .trash-icon {
  width: 17px;
  height: 17px;
}
.delete-button.labeled {
  color: var(--danger);
  padding-inline: 8px;
  background: color-mix(in srgb, var(--danger) 7%, transparent);
}
.labeled .trash-icon {
  margin-right: 5px;
  width: 15px;
  height: 15px;
}
.delete-button:not(.disabled):is(:hover, :focus-visible) {
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 12%, transparent);
}
.delete-button:focus-visible {
  box-shadow: inset 0 0 0 1px var(--danger);
}
.delete-button :deep(.q-focus-helper) {
  display: none;
}
</style>
