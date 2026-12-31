<template>
  <div class="target-action">
    <div class="line">
      <b>找到后</b><q-space />
      <small>{{
        disabled
          ? "图片坐标无法操作桌面"
          : modelValue === "none"
          ? "不操作鼠标"
          : modelValue === "move"
          ? "移到中心，不点击"
          : "在目标中心执行"
      }}</small>
    </div>
    <div class="choices" role="group" aria-label="找到后的鼠标操作">
      <button
        type="button"
        v-for="opt in targetActions"
        :key="opt.value"
        :aria-pressed="opt.value === (disabled ? 'none' : modelValue)"
        :disabled="disabled && opt.value !== 'none'"
        @click="$emit('update:modelValue', opt.value)"
      >
        <q-icon :name="opt.icon" size="17px" /><span>{{ opt.label }}</span>
      </button>
    </div>
  </div>
</template>
<script setup>
import { targetActions } from "js/composer/targetActions";
defineProps({
  modelValue: { type: String, default: "none" },
  disabled: Boolean,
});
defineEmits(["update:modelValue"]);
</script>
<style scoped>
.target-action {
  display: grid;
  gap: 8px;
}
.choices {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 12px;
  background: var(--soft);
}
.choices button {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 8px 0;
  color: var(--sub);
  font-size: 12px;
  border-radius: 8px;
}
.choices button[aria-pressed="true"] {
  color: var(--blue);
  background: var(--base);
  box-shadow: 0 1px 5px #10215215;
}
.choices button:disabled {
  opacity: 0.42;
  cursor: default;
}
</style>
