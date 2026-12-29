<template>
  <q-list @click.capture="$root.previewTheme = null">
    <q-expansion-item group="appearance" :disable="!$root.isVIP">
      <template #header>
        <q-item-section side><q-icon name="palette" /></q-item-section>
        <q-item-section>主题色</q-item-section>
        <q-item-section side>
          <span
            class="swatch"
            :style="{ background: $root.accentColor }"
          />
        </q-item-section>
      </template>
      <q-color
        flat
        v-model="$root.profile.primaryColor"
        format-model="hex"
        @update:model-value="$root.profile.primaryShade = 0"
        default-view="palette"
        class="full-width"
        @change="setPrimaryColor"
      />
      <q-btn
        flat
        dense
        color="primary"
        class="full-width"
        label="恢复默认主题色"
        @click="resetPrimary"
      />
    </q-expansion-item>
    <q-expansion-item
      group="appearance"
      icon="image"
      label="背景图片"
      :disable="!$root.isVIP"
    >
      <q-list>
        <q-item>
          <q-item-section>
            <q-file
              v-model="selectFileLight"
              label="亮色模式背景"
              dense
              outlined
              class="full-width"
              accept=".jpg,.png,jpeg"
              @update:model-value="() => setBackgroundImg('light')"
            >
              <template v-slot:prepend>
                <q-icon name="light_mode" />
              </template>
            </q-file>
          </q-item-section>
        </q-item>
        <q-item>
          <q-item-section>
            <q-file
              v-model="selectFileDark"
              label="暗色模式背景"
              dense
              outlined
              class="full-width"
              accept=".jpg,.png,.webp"
              @update:model-value="() => setBackgroundImg('dark')"
            >
              <template v-slot:prepend>
                <q-icon name="dark_mode" />
              </template>
            </q-file>
          </q-item-section>
        </q-item>
        <q-item>
          <q-item-section>
            <DeleteButton
              label="删除背景图片"
              class="full-width"
              @click="removeBackgroundImg"
            />
          </q-item-section>
        </q-item>
      </q-list>
    </q-expansion-item>
    <q-item :disable="!$root.isVIP">
      <q-item-section side><q-icon name="blur_on" /></q-item-section>
      <q-item-section
        >玻璃效果
        <q-item-label caption>{{
          $root.glass.blur === 0
            ? "已关闭"
            : $root.useHostAcrylic
            ? "亚克力 + 面板模糊"
            : "面板模糊"
        }}</q-item-label>
      </q-item-section>
      <q-item-section side>
        <q-slider
          :model-value="$root.glass.blur"
          @update:model-value="$root.profile.glassEffect = $event"
          :min="0"
          :max="12"
          :disable="!$root.isVIP"
          label
          dense
          style="width: 104px"
          aria-label="玻璃效果"
          @change="$root.saveProfile"
        />
      </q-item-section>
      <q-tooltip
        >调高强度可增强面板模糊，设为 0 关闭。支持亚克力时，强度越高，透出的系统背景越多。</q-tooltip
      >
    </q-item>
    <q-item tag="label" :disable="!$root.isVIP">
      <q-item-section side>
        <q-icon name="label" />
      </q-item-section>
      <q-item-section>紧凑标签栏</q-item-section>
      <q-tooltip>更为紧凑的标签栏，适用于标签非常多的情形</q-tooltip>
      <q-item-section side>
        <q-toggle
          dense
          v-model="$root.profile.denseTagBar"
          :disable="!$root.isVIP"
          color="primary"
          @update:model-value="$root.saveProfile"
        />
      </q-item-section>
    </q-item>
  </q-list>
</template>

<script>
import DeleteButton from "components/common/DeleteButton.vue";
import pictureCompress from "picture-compressor";

export default {
  components: { DeleteButton },
  name: "PersonalizeMenu",
  data() {
    return {
      selectFileLight: null,
      selectFileDark: null,
    };
  },
  methods: {
    setPrimaryColor() {
      this.$root.saveProfile();
    },
    resetPrimary() {
      this.$root.profile.primaryShade = 0;
      this.$root.profile.primaryColor = this.$root.profile.defaultPrimaryColor;
      this.setPrimaryColor();
    },
    async setBackgroundImg(mode) {
      const file =
        mode === "light" ? this.selectFileLight : this.selectFileDark;
      if (!file) return;
      const processedImage = await this.compressingPic(
        window.resolveFileToBase64(file.path)
      );

      this.$root.profile.themeId = "";
      this.$root.profile.previousAccent = "";
      delete this.$root.profile.previousShade;
      delete this.$root.profile.previousGlassEffect;
      if (mode === "light") {
        this.$root.profile.backgroundImgLight = processedImage;
      } else {
        this.$root.profile.backgroundImgDark = processedImage;
      }
      this.$root.saveProfile();
    },
    removeBackgroundImg() {
      this.$root.profile.backgroundImgLight = "";
      this.$root.profile.backgroundImgDark = "";
      this.$root.saveProfile();
    },

    async compressingPic(img) {
      let compressedImage = await pictureCompress({
        img: img,
        width: 1280,
        height: 720,
        type: "jpg",
        quality: 0.8,
      });
      return compressedImage.img;
    },
  },
};
</script>

<style scoped>
.swatch {
  width: 16px;
  height: 16px;
  border-radius: 50%;
}
</style>
