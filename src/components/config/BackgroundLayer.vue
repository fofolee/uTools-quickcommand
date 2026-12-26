<template>
  <div
    class="background-layer"
    :class="{ 'host-acrylic': $root.acrylic && !wallpaper }"
    :style="{ backgroundImage: wallpaper ? `url('${wallpaper}')` : 'none' }"
  ></div>
</template>

<script>
export default {
  name: "BackgroundLayer",
  computed: {
    wallpaper() {
      const profile = this.$root.profile;
      return this.$q.dark.isActive
        ? profile.backgroundImgDark
        : profile.backgroundImgLight;
    },
  },
};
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
</style>
