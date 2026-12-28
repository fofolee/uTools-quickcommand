<template>
  <div>
    <q-select
      filled
      dense
      label="已有命令"
      :options="options"
      map-options
      emit-value
      :model-value="args[0]"
      @update:model-value="update($event, args[1])"
    />
    <VariableInput
      class="q-mt-sm"
      label="输入内容"
      :model-value="args[1]"
      @update:model-value="update(args[0], $event)"
    />
    <div class="text-caption q-mt-sm">
      运行时读取最新版本，输出为日志数组，超时 60 秒。
    </div>
  </div>
</template>
<script setup>
import { computed } from "vue";
import { useCommandManager } from "js/commandManager";
import VariableInput from "../common/VariableInput.vue";
import {
  newVarInputVal,
  stringifyVarInputVal,
} from "js/composer/varInputValManager";
const props = defineProps({ modelValue: Object });
const emit = defineEmits(["update:modelValue"]);
const { state, getAllQuickCommands } = useCommandManager();
if (!Object.keys(state.allQuickCommands).length) getAllQuickCommands();
const options = computed(() =>
  Object.values(state.allQuickCommands)
    .filter((c) => c.features.code !== state.currentCommand?.features?.code)
    .map((c) => ({
      label: c.features.explain || c.features.code,
      value: c.features.code,
    }))
);
const args = computed(() => props.modelValue.argvs || ["", newVarInputVal()]);
function update(id, input) {
  emit("update:modelValue", {
    ...props.modelValue,
    argvs: [id, input],
    summary: options.value.find((c) => c.value === id)?.label,
    code:
      "quickcomposer.invoke(" +
      JSON.stringify(id) +
      "," +
      (stringifyVarInputVal(input) || '""') +
      ")",
  });
}
</script>
