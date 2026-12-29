<template>
  <section class="studio">
    <div class="tabs">
      <button
        v-for="tab in ['主题工作室', '命令卡片']"
        :key="tab"
        :aria-pressed="page === tab"
        @click="page = tab"
      >
        {{ tab }}
      </button>
    </div>
    <div class="row items-center justify-between">
      <p>
        {{ $root.isVIP ? "实时预览，应用后保存。" : "免费预览，会员可保存。" }}
      </p>
      <q-btn
        v-if="cards ? profile.cardAppearance : profile.themeId"
        flat
        dense
        :label="cards ? '还原卡片' : '还原外观'"
        @click="restore"
      />
    </div>
    <CardStylePicker v-if="cards" />
    <div v-else class="themes">
      <button
        v-for="t in themes"
        :key="t.id"
        :aria-pressed="$root.activeTheme?.id === t.id"
        :style="{
          backgroundImage: themeBackground(t, $q.dark.isActive),
          '--tint': t.accent,
        }"
        @click="$root.previewTheme = { ...t, shade: 0 }"
      >
        <span class="swatch" />{{ t.name }}
        <q-icon
          v-if="$root.activeTheme?.id === t.id"
          name="check"
          size="13px"
          class="q-ml-auto"
        />
      </button>
    </div>
    <div v-if="!cards && (preview || $root.isVIP)" class="shade">
      <div class="row items-center">
        <span class="swatch" :style="{ '--tint': $root.accentColor }" />
        主题色深浅
        <q-space />
        <small>{{ shade > 0 ? "+" : "" }}{{ shade }}%</small>
        <q-btn
          flat
          dense
          icon="restart_alt"
          label="重置"
          aria-label="重置主题色深浅"
          :disable="!shade"
          @click="
            setShade(0);
            saveShade();
          "
        />
      </div>
      <div class="row items-center no-wrap">
        深
        <q-slider
          class="col q-mx-md"
          aria-label="主题色深浅"
          :min="-45"
          :max="45"
          :model-value="shade"
          @update:model-value="setShade"
          @change="saveShade"
        />
        浅
      </div>
    </div>
    <div class="row items-center justify-end q-mt-sm">
      <q-btn v-if="preview" flat dense label="取消预览" @click="clearPreview" />
      <q-btn
        v-if="$root.isVIP"
        unelevated
        color="primary"
        :label="cards ? '应用样式' : '应用主题'"
        :disable="!preview"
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
  <slot v-if="!cards" />
</template>
<script>
import { themes, themeBackground } from "js/options/themes";

import CardStylePicker from "./CardStylePicker.vue";

export default {
  components: { CardStylePicker },
  emits: ["membership"],
  data: () => ({ themes, page: "主题工作室" }),
  computed: {
    cards() {
      return this.page === "命令卡片";
    },
    preview() {
      return this.cards ? this.$root.previewCard : this.$root.previewTheme;
    },
    shade() {
      return (
        (this.preview ? this.preview.shade : this.profile.primaryShade) || 0
      );
    },
    profile() {
      return this.$root.profile;
    },
  },
  watch: {
    page: "clearPreview",
  },
  beforeUnmount() {
    this.clearPreview();
  },
  methods: {
    themeBackground,
    setShade(value) {
      if (this.preview) this.preview.shade = value;
      else if (this.$root.isVIP) this.profile.primaryShade = value;
    },
    saveShade() {
      if (!this.preview && this.$root.isVIP) this.$root.saveProfile();
    },
    clearPreview() {
      this.$root.previewTheme = null;
      this.$root.previewCard = null;
    },
    apply() {
      const selected = this.preview;
      if (!this.$root.isVIP || !selected) return;
      const p = this.profile;
      if (this.cards) {
        p.cardAppearance = selected;
      } else {
        if (!p.themeId) {
          p.previousAccent = p.primaryColor;
          p.previousShade = p.primaryShade;
          p.previousGlassEffect = p.glassEffect;
        }
        p.themeId = selected.id;
        p.primaryColor = selected.accent;
        p.primaryShade = selected.shade || 0;
        p.glassEffect = selected.glassEffect;
      }
      this.clearPreview();
      this.$root.saveProfile();
    },
    restore() {
      const p = this.profile;
      if (this.cards) {
        p.cardAppearance = null;
      } else {
        p.primaryColor = p.previousAccent || p.defaultPrimaryColor;
        p.primaryShade = p.previousShade || 0;
        delete p.previousShade;
        if ("previousGlassEffect" in p) {
          p.glassEffect = p.previousGlassEffect;
          delete p.previousGlassEffect;
        }
        p.previousAccent = p.themeId = "";
      }
      this.clearPreview();
      this.$root.saveProfile();
    },
  },
};
</script>
<style scoped>
.shade {
  margin-top: 12px;
  padding: 6px 8px 0;
  border-radius: 10px;
  background: var(--wash);
}
.shade .swatch {
  margin-right: 7px;
}
.shade .q-btn {
  margin-left: 8px;
  font-size: 12px;
}
.studio {
  padding: 6px 4px 10px;
  border-bottom: 1px solid var(--wash);
  font-size: 13px;
}
p {
  font-size: 12px;
  opacity: 0.7;
  margin: 10px 0;
}
.tabs {
  display: flex;
  padding: 3px;
  border-radius: 10px;
  background: var(--wash);
}
.tabs button {
  flex: 1;
  cursor: pointer;
  font: inherit;
  color: inherit;
  border: 0;
  background: none;
  border-radius: 8px;
  padding: 6px;
}
.tabs button[aria-pressed="true"] {
  background: var(--q-primary);
  color: white;
}
.themes {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 5px;
}
.themes button {
  display: flex;
  align-items: center;
  gap: 5px;
  border-radius: 10px;
  border: 1px solid transparent;
  background-clip: padding-box;
  color: inherit;
  cursor: pointer;
  padding: 12px 6px;
  font: inherit;
}
.themes button:hover,
.themes button[aria-pressed="true"] {
  border-color: var(--tint);
}
.swatch {
  background: var(--tint);
  width: 13px;
  height: 13px;
  border-radius: 50%;
}
.q-btn {
  font-size: 12px;
  border-radius: 8px;
}
</style>
