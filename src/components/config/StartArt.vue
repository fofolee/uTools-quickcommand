<template>
  <svg
    viewBox="0 0 190 100"
    aria-hidden="true"
    fill="none"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <g v-if="type === 'ai'">
      <g transform="rotate(-7 80 46)">
        <path
          d="M49 18h66q11 0 11 11v25q0 10-11 10H66L50 75V64q-11 0-11-10V29q0-11 10-11Z"
          class="sheet"
        />
        <path
          d="M55 34h47M55 46h28"
          stroke="currentColor"
          opacity=".58"
          stroke-width="4"
        />
      </g>
      <path
        d="M99 40h43q9 0 9 9v21q0 8-9 8v10l-14-10H99q-9 0-9-8V49q0-9 9-9Z"
        fill="currentColor"
      />
      <path
        d="M120 46q1 11 13 13-12 1-13 13-2-12-13-13 11-2 13-13"
        fill="var(--base)"
      />
      <path
        d="M146 11q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10"
        fill="currentColor"
      />
    </g>
    <g v-else-if="type === 'quickcommand'">
      <rect x="42" y="15" width="106" height="70" rx="9" class="sheet" />
      <path d="M43 33h104" stroke="currentColor" opacity=".25" />
      <path
        d="M55 24h.1m8 0h.1m8 0h.1"
        stroke="currentColor"
        stroke-width="4"
      />
      <path
        d="m71 47-12 11 12 10m30-21 12 11-12 10M91 44 81 72"
        stroke="currentColor"
        stroke-width="4"
      />
      <rect x="124" y="54" width="33" height="33" rx="10" fill="currentColor" />
      <path d="m137 63 11 7.5-11 7.5Z" fill="var(--base)" />
    </g>
    <g v-else>
      <path
        d="M51 50h19c17 0 9-24 26-24h30M70 50c17 0 9 24 26 24h30"
        stroke="currentColor"
        stroke-width="3"
      />
      <rect x="27" y="31" width="38" height="38" rx="11" fill="currentColor" />
      <path d="M43 41 55 50 43 59Z" fill="var(--base)" />
      <rect x="113" y="10" width="49" height="32" rx="9" class="sheet" />
      <path d="m129 26 6 6 11-12" stroke="currentColor" stroke-width="3" />
      <rect x="113" y="58" width="49" height="32" rx="9" class="sheet" />
      <path d="M128 70h19m-19 8h11" stroke="currentColor" stroke-width="3" />
      <circle cx="78" cy="50" r="5" class="sheet" />
    </g>
  </svg>
</template>
<script setup>
defineProps({ type: String });
</script>
<style scoped>
svg {
  width: 100%;
  height: clamp(96px, 15cqw, 140px);
  border-radius: 12px;
  margin-bottom: 14px;
  color: var(--ink);
  background: radial-gradient(
        color-mix(in srgb, currentColor 15%, transparent) 0.8px,
        transparent 1px
      )
      center/12px 12px,
    linear-gradient(
      135deg,
      color-mix(in srgb, var(--tone) 7%, transparent),
      color-mix(in srgb, var(--tone) 18%, transparent)
    );
}
.sheet {
  fill: var(--base);
  stroke: currentColor;
  stroke-width: 1.6;
}
@media (max-height: 480px) {
  svg {
    height: 78px;
    margin-bottom: 9px;
  }
}
</style>
