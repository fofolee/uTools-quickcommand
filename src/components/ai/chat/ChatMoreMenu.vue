<template>
  <q-btn flat dense round size="sm" icon="more_horiz" aria-label="更多对话操作">
    <q-menu
      anchor="top right"
      self="bottom right"
      :offset="[0, 6]"
      @keydown.esc.stop
    >
      <q-list dense class="chat-more-menu">
        <q-item
          v-if="hasMessages"
          clickable
          v-close-popup
          @click="$emit('update:renderMd', !renderMd)"
        >
          <q-item-section side>
            <q-icon :name="renderMd ? 'code' : 'article'" size="17px" />
          </q-item-section>
          <q-item-section>{{
            renderMd ? "查看原文" : "渲染 Markdown"
          }}</q-item-section>
        </q-item>
        <q-item clickable v-close-popup @click="help">
          <q-item-section side
            ><q-icon name="help_outline" size="17px"
          /></q-item-section>
          <q-item-section>使用帮助</q-item-section>
        </q-item>
      </q-list>
    </q-menu>
  </q-btn>
</template>
<script setup>
defineProps({ hasMessages: Boolean, renderMd: Boolean });
defineEmits(["update:renderMd"]);
function help() {
  window.showUb.help("#KUCwm");
}
</script>
<style scoped>
.chat-more-menu {
  min-width: 150px;
  width: max-content;
  white-space: nowrap;
  padding: 5px;
  background: var(--utools-bg-color);
  font-size: 13px;
}
.chat-more-menu .q-item {
  border-radius: 6px;
  padding: 6px 12px;
}
.chat-more-menu .q-item__section--side {
  padding-right: 10px;
}
</style>
