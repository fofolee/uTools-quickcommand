<template>
  <svg
    class="trash-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path v-if="bulk" d="M2 9h4M3 13h3.5M4.5 17H7" />
    <g :transform="bulk ? 'translate(5 0) scale(.86 1)' : undefined">
      <path
        d="M3.5 6h17M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6"
      />
      <path d="M5.5 6l.9 13a2 2 0 0 0 2 2h7.2a2 2 0 0 0 2-2l.9-13" />
      <path d="M10 10v7m4-7v7" />
    </g>
  </svg>
</template>

<script setup>
defineProps({ bulk: Boolean });
</script>

<style scoped>
.trash-icon {
  width: 18px;
  height: 18px;
  flex: none;
}
</style>
