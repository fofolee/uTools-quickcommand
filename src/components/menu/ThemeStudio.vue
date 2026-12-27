<template>
  <section class="studio">
    <div class="row items-center justify-between">
      <strong>主题工作室</strong>
      <q-btn
        v-if="profile.themeId"
        flat
        dense
        label="还原外观"
        @click="restore"
      />
    </div>
    <p>
      {{
        $root.isVIP ? "点击预览，应用后保存。" : "免费预览，会员可保存主题。"
      }}
    </p>
    <div class="themes">
      <button
        v-for="t in themes"
        :key="t.id"
        :aria-pressed="$root.activeTheme?.id === t.id"
        :style="{
          background: themeBackground(t, $q.dark.isActive),
          '--tint': t.accent,
        }"
        @click="$root.previewTheme = t"
      >
        <span class="swatch" />{{ t.name }}
        <q-icon
          v-if="$root.activeTheme?.id === t.id"
          name="check"
          size="16px"
          class="q-ml-auto"
        />
      </button>
    </div>
    <div class="row items-center justify-end q-mt-sm">
      <q-btn
        v-if="$root.previewTheme"
        flat
        dense
        label="取消预览"
        @click="$root.previewTheme = null"
      />
      <q-btn
        v-if="$root.isVIP"
        unelevated
        color="primary"
        label="应用主题"
        :disable="!$root.previewTheme"
        @click="apply"
      />
      <q-btn
        v-else
        flat
        color="primary"
        label="查看会员权益"
        @click="$emit('membership')"
      />
    </div>
  </section>
</template>
<script>
import { themes, themeBackground } from "js/options/themes";

export default {
  emits: ["membership"],
  data: () => ({ themes }),
  computed: {
    profile() {
      return this.$root.profile;
    },
  },
  beforeUnmount() {
    this.$root.previewTheme = null;
  },
  methods: {
    themeBackground,
    apply() {
      const selected = this.$root.previewTheme;
      if (!this.$root.isVIP || !selected) return;
      const p = this.profile;
      if (!p.themeId) {
        p.previousAccent = p.primaryColor;
        p.previousGlassEffect = p.glassEffect;
      }
      p.themeId = selected.id;
      p.primaryColor = selected.accent;
      p.glassEffect = selected.glassEffect;
      this.$root.previewTheme = null;
      this.$root.saveProfile();
    },
    restore() {
      const p = this.profile;
      p.primaryColor = p.previousAccent || p.defaultPrimaryColor;
      if ("previousGlassEffect" in p) {
        p.glassEffect = p.previousGlassEffect;
        delete p.previousGlassEffect;
      }
      p.previousAccent = p.themeId = "";
      this.$root.previewTheme = null;
      this.$root.saveProfile();
    },
  },
};
</script>
<style scoped>
.studio {
  padding: 6px 4px 10px;
  border-bottom: 1px solid var(--wash);
  font-size: 13px;
}
p {
  font-size: 12px;
  opacity: 0.7;
  margin: 4px 0 12px;
}
.themes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.themes button {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 10px;
  border: 1px solid transparent;
  color: inherit;
  cursor: pointer;
  padding: 14px 10px;
  font: inherit;
}
.themes button:hover,
.themes button[aria-pressed="true"] {
  border-color: var(--tint);
}
.swatch {
  background: var(--tint);
  width: 16px;
  height: 16px;
  border-radius: 50%;
}
.q-btn {
  font-size: 12px;
  border-radius: 8px;
}
</style>
