<template>
  <div
    class="background-layer"
    :class="{ themed: $root.activeTheme }"
    :style="{
      backgroundImage: $root.activeTheme
        ? themeBackground(
            $root.activeTheme,
            $q.dark.isActive,
            $root.useHostAcrylic
          )
        : $root.wallpaper
        ? `url('${$root.wallpaper}')`
        : 'none',
    }"
  ></div>
</template>

<script setup>
import { themeBackground } from "js/options/themes";
</script>

<style scoped>
.background-layer {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 0;
  background-position: center;
  background-repeat: no-repeat;
  background-size: cover;
  background-attachment: fixed;
}
/* 顶栏由 uTools 绘制，交界处保留宿主底色，向下逐渐显出主题。 */
.themed {
  --fade: linear-gradient(to bottom, transparent 8px, #0004 24%, #000 68%);
  -webkit-mask-image: var(--fade);
  mask-image: var(--fade);
}
.body--dark .themed {
  --fade: linear-gradient(to bottom, transparent 8px, #0003 30%, #000 76%);
}
</style>
