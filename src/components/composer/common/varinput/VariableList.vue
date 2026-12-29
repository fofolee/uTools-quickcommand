<template>
  <q-btn
    dense
    flat
    no-caps
    :label="label"
    :icon="icon"
    class="variable-button"
    :aria-label="label || '选择变量或子流程'"
  >
    <q-menu
      class="composer-canvas action-menu"
      :offset="[0, 6]"
      @before-show="query = ''"
    >
      <div class="picker">
        <q-input
          dense
          borderless
          autofocus
          :placeholder="showFunctionList ? '搜索变量或子流程' : '搜索变量'"
          v-model="query"
          ><template #prepend><q-icon name="search" size="18px" /></template
        ></q-input>
        <q-list dense>
          <q-item
            v-for="v in items"
            :key="v.type + v.name"
            clickable
            v-close-popup
            @click="$emit('emitValue', 'var', v.expression || v.name)"
          >
            <q-item-section
              ><q-item-label class="text-primary">{{ v.name }}</q-item-label
              ><q-item-label caption
                >{{
                  v.sourceCommand?.index != null
                    ? "第 " + (v.sourceCommand.index + 1) + " 步 · "
                    : ""
                }}{{ v.sourceCommand?.label || v.label }}</q-item-label
              ></q-item-section
            >
            <q-item-section side
              ><q-icon
                :name="v.expression ? 'functions' : 'data_object'"
                size="16px"
            /></q-item-section>
            <q-tooltip v-if="v.description">{{ v.description }}</q-tooltip>
          </q-item>
          <div v-if="!items.length" class="q-pa-sm text-caption">
            暂无匹配项。在上游节点设置输出，或在流程管理中添加变量和子流程。
          </div>
        </q-list>
      </div>
    </q-menu></q-btn
  >
</template>
<script setup>
import { computed, inject, ref } from "vue";
const props = defineProps({
  label: String,
  icon: { type: String, default: "data_object" },
  showVariableList: { type: Boolean, default: true },
  showGlobalVariables: { type: Boolean, default: true },
  showFunctionList: Boolean,
});
defineEmits(["emitValue"]);
const getVars = inject("getCurrentVariables", () => []),
  getFns = inject("getCurrentFunctions", () => []),
  params = inject("getFunctionParams", () => []);
const query = ref("");
const items = computed(() => {
  const all = new Map();
  if (props.showVariableList)
    for (const v of getVars())
      if (props.showGlobalVariables || v.type !== "global") all.set(v.name, v);
  if (props.showFunctionList)
    for (const f of getFns())
      all.set(f.id, {
        ...f,
        type: "function",
        expression:
          f.name +
          "(" +
          params(f.id)
            .map((v) => v.name)
            .join(", ") +
          ")",
      });
  return [...all.values()].filter((v) =>
    (v.name + " " + (v.label || v.sourceCommand?.label || ""))
      .toLowerCase()
      .includes(query.value.toLowerCase())
  );
});
</script>
<style scoped>
.variable-button {
  width: 100%;
  border-radius: 9px;
  background: var(--wash);
  color: var(--blue);
  font-size: 13px;
}
.picker .q-item:hover {
  background: var(--wash);
}

.picker {
  min-width: 250px;
  max-width: 360px;
  max-height: 330px;
  padding: 6px 12px;
  overflow: auto;
}
.picker .q-item {
  padding: 9px;
  border-radius: 8px;
}
</style>
