<template>
  <aside class="assistant-pane" :style="{ width: width + 'px' }">
    <div
      class="divider"
      role="separator"
      aria-label="调整 Agent 宽度"
      aria-orientation="vertical"
      tabindex="0"
      title="拖动调整宽度，双击恢复默认"
      @pointerdown="start"
      @pointermove="move"
      @lostpointercapture="save"
      @dblclick="resize(defaultWidth)"
      @keydown.left.prevent="resize($el.offsetWidth + 16)"
      @keydown.right.prevent="resize($el.offsetWidth - 16)"
      @keydown.enter.prevent="resize(defaultWidth)"
    />
    <slot />
  </aside>
</template>

<script>
export default {
  props: {
    defaultWidth: { type: Number, required: true },
    storageKey: { type: String, default: "qc.editor.agentWidth" },
  },
  data() {
    return {
      width: Number(localStorage.getItem(this.storageKey)) || this.defaultWidth,
      origin: 0,
    };
  },
  methods: {
    start(event) {
      if (event.button !== 0) return;
      this.origin = event.clientX + this.$el.offsetWidth;
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    move(event) {
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        this.resize(this.origin - event.clientX, false);
    },
    resize(width, persist = true) {
      const total = this.$el.parentElement.clientWidth;
      this.width = Math.round(
        Math.min(Math.max(width, 270), Math.max(total - 240, 270))
      );
      if (persist) this.save();
    },
    save() {
      localStorage.setItem(this.storageKey, String(this.width));
    },
  },
};
</script>

<style scoped>
.assistant-pane {
  position: relative;
  flex: none;
  max-width: max(270px, 100% - 240px);
  min-width: 270px;
}
.divider {
  position: absolute;
  inset: 0 auto 0 -4px;
  width: 7px;
  z-index: 5;
  cursor: col-resize;
  touch-action: none;
  user-select: none;
}
.divider::before {
  content: "";
  position: absolute;
  inset: 10px 3px;
  background: color-mix(in srgb, currentColor 14%, transparent);
}
.divider:is(:hover, :active, :focus-visible)::before {
  inset: 0 2px;
  background: var(--q-primary);
}
@container (max-width: 509px) {
  .assistant-pane {
    position: absolute;
    inset: 0;
    width: 100% !important;
    min-width: 0;
    max-width: none;
    z-index: 6;
    background: var(--utools-bg-color);
  }
  .divider {
    display: none;
  }
}
</style>
