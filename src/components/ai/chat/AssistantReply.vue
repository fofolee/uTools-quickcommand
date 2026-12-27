<template>
  <details v-if="reply.thinking" class="reasoning">
    <summary>
      <q-icon name="chevron_right" size="15px" />思考过程
    </summary>
    <div>{{ reply.thinking }}</div>
  </details>
  <div
    v-if="reply.answer && renderMd"
    class="message-content markdown"
    v-html="markdown"
    @click="openLink"
  />
  <div v-else-if="reply.answer" class="message-content pre-text">
    {{ reply.answer }}
  </div>
</template>
<script setup>
import { computed } from "vue";
const { splitAssistantText } = require("js/ai/assistantText");
const props = defineProps({ content: String, renderMd: Boolean });
const reply = computed(() => splitAssistantText(props.content));
const markdown = computed(() => window.aiResponseParser(reply.value.answer));
function openLink(event) {
  const link = event.target.closest("a");
  if (!link?.href) return;
  event.preventDefault();
  window.utools.shellOpenExternal(link.href);
}
</script>
<style scoped>
.reasoning {
  font-size: 12px;
  opacity: 0.75;
  line-height: 1.6;
}
summary {
  display: flex;
  align-items: center;
  gap: 3px;
  cursor: pointer;
  width: fit-content;
}
.reasoning[open] .q-icon {
  transform: rotate(90deg);
}
.reasoning div {
  margin: 5px 0;
  padding-left: 10px;
  border-left: 2px solid var(--q-primary);
  white-space: pre-wrap;
  max-height: 160px;
  overflow: auto;
  user-select: text;
}
.message-content.markdown :deep(pre),
.message-content.markdown :deep(code) {
  background: var(--ai-code);
  color: var(--ai-ink);
}
.message-content.markdown :deep(pre code) {
  background: transparent;
  color: inherit;
}
.message-content.markdown :deep(blockquote) {
  color: var(--ai-ink);
  border-left: 3px solid var(--q-primary);
  background: var(--ai-surface);
  margin: 6px 0;
  padding: 4px 10px;
}
.message-content.markdown :deep(a) {
  color: color-mix(in srgb, var(--q-primary) 42%, currentColor);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.message-content.markdown :deep(table) {
  display: block;
  overflow-x: auto;
  border-collapse: collapse;
  margin-block: 6px;
}
.message-content.markdown :deep(th) {
  background: var(--ai-code);
}
.message-content.markdown :deep(:is(th, td)) {
  border: 1px solid var(--border-color);
  padding: 4px 8px;
}
.message-content.markdown :deep(hr) {
  border-color: var(--border-color);
}
</style>
