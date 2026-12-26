<template>
  <div
    class="drop-area"
    @dragenter="isDragging = true"
    @dragleave="isDragging = false"
    @drop="isDragging = false"
    :class="{
      'drop-area-dragging': isDragging,
    }"
  >
    <template v-if="type === 'add'">
      <div class="add-area">
        <q-icon name="add" size="32px" />
      </div>
    </template>
    <template v-else-if="type === 'empty'">
      <div class="empty-area">
        <q-icon name="account_tree" size="26px" class="flow-icon" />
        <strong>添加第一个操作</strong>
        <span>从左侧搜索或展开分类，将操作拖到这里</span>
      </div>
    </template>
  </div>
</template>

<script>
import { defineComponent } from "vue";

export default defineComponent({
  name: "EmptyFlow",
  props: {
    type: {
      type: String,
      default: "add",
    },
  },
  data() {
    return {
      isDragging: false,
    };
  },
});
</script>

<style scoped>
.drop-area {
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px dashed color-mix(in srgb, currentColor 22%, transparent);
  border-radius: 10px;
  flex: 1;
  user-select: none;
  transition: all 0.3s ease;
}

.drop-area:has(.add-area) {
  margin: 8px 0;
}

.drop-area-dragging {
  background-color: var(--q-primary-opacity-10);
  border-color: var(--q-primary);
  position: relative;
  animation: shake 0.5s ease-in-out infinite;
}

@keyframes shake {
  0%,
  100% {
    transform: rotate(0deg);
  }
  25% {
    transform: rotate(-0.1deg);
  }
  75% {
    transform: rotate(0.1deg);
  }
}

.add-area,
.empty-area {
  display: flex;
  align-items: center;
  justify-content: center;
  color: grey;
}

.add-area {
  height: 30px;
}

.empty-area {
  height: 230px;
  flex-direction: column;
  gap: 8px;
  color: inherit;
  pointer-events: none;
}
.empty-area span {
  opacity: 0.65;
  font-size: 13px;
}
.flow-icon {
  padding: 12px;
  margin-bottom: 6px;
  color: var(--q-primary);
  background: var(--q-primary-opacity-10);
  border-radius: 14px;
}
</style>
