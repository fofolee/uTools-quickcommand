<template>
  <svg
    viewBox="0 0 190 100"
    aria-hidden="true"
    fill="none"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <g v-if="type === 'ai'">
      <g color="#398bcf" transform="rotate(-7 80 46)">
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
      <g transform="translate(88 24) scale(2.7)">
        <path
          :d="botFrame"
          fill="var(--action)"
          stroke="var(--action)"
          stroke-width="1.25"
        />
        <path :d="botFace" fill="#fff" />
        <circle cx="12" cy="3" r="1.45" fill="var(--action)" />
      </g>
      <path
        d="M146 11q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10"
        fill="#f9ad32"
      />
    </g>
    <g v-else-if="type === 'quickcommand'">
      <rect
        x="42"
        y="15"
        color="#5588d8"
        width="106"
        height="70"
        rx="9"
        class="sheet"
      />
      <path d="M43 33h104" stroke="#5588d8" opacity=".45" />
      <circle cx="55" cy="24" r="2.4" fill="#fc746d" />
      <circle cx="63" cy="24" r="2.4" fill="#f5b841" />
      <circle cx="71" cy="24" r="2.4" fill="#27be8c" />
      <path
        d="m71 47-12 11 12 10m30-21 12 11-12 10M91 44 81 72"
        stroke="var(--action)"
        stroke-width="4"
      />
      <rect x="124" y="54" width="33" height="33" rx="10" fill="#18b28b" />
      <path
        :d="playPath"
        transform="translate(128 59) scale(.95)"
        fill="#fff"
      />
    </g>
    <g v-else>
      <path
        d="M51 50h19c17 0 9-24 26-24h30M70 50c17 0 9 24 26 24h30"
        stroke="#9076de"
        stroke-width="3"
      />
      <rect x="27" y="31" width="38" height="38" rx="11" fill="var(--action)" />
      <path :d="playPath" transform="translate(32 37) scale(1.1)" fill="#fff" />
      <rect
        color="#23b38e"
        x="113"
        y="10"
        width="49"
        height="32"
        rx="9"
        class="sheet"
      />
      <path d="m129 26 6 6 11-12" stroke="#23b38e" stroke-width="3" />
      <rect
        color="#5286ee"
        x="113"
        y="58"
        width="49"
        height="32"
        rx="9"
        class="sheet"
      />
      <path d="M128 70h19m-19 8h11" stroke="#5286ee" stroke-width="3" />
      <circle color="#9076de" cx="78" cy="50" r="5" class="sheet" />
    </g>
  </svg>
</template>
<script setup>
import { botFace, botFrame, playPath } from "js/icons";
defineProps({ type: String });
</script>
<style scoped>
svg {
  width: 100%;
  height: clamp(96px, 15cqw, 140px);
  margin-bottom: 14px;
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
