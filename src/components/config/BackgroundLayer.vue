<template>
  <div
    class="background-layer"
    :style="{
      backgroundImage: $root.wallpaper ? `url('${$root.wallpaper}')` : 'none',
    }"
  ></div>
</template>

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
</style>
