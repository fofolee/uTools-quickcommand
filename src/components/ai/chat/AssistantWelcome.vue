<template>
  <div v-if="management" class="hero">
    <q-icon name="auto_awesome" size="34px" color="primary" />
    <h1>今天想自动化什么？</h1>
    <p>用一句话创建、运行和管理命令，也可以问我怎么用。</p>
  </div>
  <div class="welcome" :class="{ wide: management }">
    <strong v-if="!management">想对当前脚本做什么？</strong>
    <button
      v-for="item in suggestions"
      :key="item.text"
      @click="$emit('suggest', item.text)"
    >
      <q-icon :name="item.icon" size="16px" />{{ item.text }}
      <q-icon v-if="management" name="north_east" size="13px" class="hint" />
    </button>
  </div>

  <button
    v-if="management && recent"
    class="recent"
    @click="$emit('select', recent.id)"
  >
    <q-icon name="history" size="16px" />继续上次对话 · {{ recent.title }}
  </button>
</template>
<script setup>
const props = defineProps({ management: Boolean, recent: Object });
defineEmits(["suggest", "select"]);
const suggestions = props.management
  ? [
      { icon: "help_outline", text: "快捷命令能做什么？" },
      { icon: "add", text: "创建IP归属地查询工具" },
      { icon: "category", text: "创建一个内存监控小组件" },
    ]
  : [
      { icon: "add", text: "帮我编写一个脚本" },
      { icon: "code", text: "解释选中的代码" },
      { icon: "bug_report", text: "检查当前脚本的问题" },
    ];
</script>
<style scoped>
.welcome {
  flex: 1;
  overflow: auto;
  padding: 12px 18px;
  display: flex;
  flex-direction: column;
  justify-content: safe center;
  align-items: flex-start;
}
.welcome:not(.wide) {
  width: fit-content;
  max-width: 100%;
  margin-inline: auto;
}
.welcome strong {
  padding: 8px;
  font-size: 14px;
}
.welcome button {
  border: none;
  background: none;
  color: inherit;
  opacity: 0.75;
  padding: 7px 8px;
  border-radius: 6px;
  cursor: pointer;
}
.welcome button:hover {
  opacity: 1;
  background: var(--transparent-bg-color);
}
.welcome i {
  margin-right: 8px;
}
.recent {
  order: 2;
  margin: 0 auto auto;
  max-width: 86%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  background: none;
  border: 0;
  cursor: pointer;
  color: inherit;
  opacity: 0.72;
}
.recent i {
  margin-right: 6px;
}
.recent:hover {
  color: var(--q-primary);
  opacity: 1;
}
.hero {
  text-align: center;
  margin-top: auto;
  padding: 22px 8px 8px;
}
.hero h1 {
  margin: 12px 0 6px;
  font-size: 25px;
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0;
}
.hero p {
  opacity: 0.68;
  font-size: 13px;
  margin: 0;
}
.welcome.wide {
  width: var(--chat-width);
  margin-inline: auto;
  order: 1;
  flex: none;
  flex-direction: row;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: auto;
  padding: 8px 0 22px;
}
.welcome.wide:has(+ .recent) {
  margin-bottom: 0;
}
.welcome.wide button {
  padding: 9px 11px;
  background: var(--transparent-bg-color);
  border-radius: 10px;
  opacity: 0.9;
}
.welcome.wide button:hover {
  background: color-mix(in srgb, var(--q-primary) 12%, transparent);
}
.hint {
  margin: 0 0 0 6px !important;
  opacity: 0.5;
}
</style>
