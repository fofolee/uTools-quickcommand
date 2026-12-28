<template>
  <div class="column q-gutter-sm">
    <b>将结果保存为变量</b
    ><span class="muted">后续节点可在输入框右侧选择变量。留空则不保存。</span>
    <q-input
      dense
      filled
      label="完整结果"
      v-model.trim="out.name"
      :placeholder="spec.suggestName || '例如 result'"
    >
      <template #append
        ><q-btn
          flat
          dense
          size="sm"
          label="建议名称"
          @click="out.name = spec.suggestName || 'result'" /><VariableList
          :show-global-variables="false"
          :show-function-list="false"
          @emit-value="(_, v) => (out.name = v)" /></template
    ></q-input>
    <template v-if="fields.length"
      ><b>提取字段</b>
      <q-input
        v-for="f in fields"
        :key="f.path"
        filled
        dense
        :label="f.label"
        :hint="f.path"
        :placeholder="f.suggestName || '变量名'"
        v-model.trim="out.details[f.path]"
      />
    </template>
    <template v-if="mode && !action.call">
      <Choice
        v-model="mode"
        :options="[
          { label: '等待结果', value: 'await' },
          { label: '后台运行', value: 'then' },
        ]"
      />
      <template v-if="mode === 'then'">
        <q-input v-model.trim="callback" filled dense label="回调子流程名称"
          ><template #append
            ><VariableList
              :show-variable-list="false"
              :show-function-list="true"
              @emit-value="(_, v) => (callback = v.split('(')[0])" /></template
        ></q-input>
        <span class="muted"
          >结果只传给回调，不在后续节点中提供。新名称会创建子流程。</span
        >
      </template></template
    >
    <span v-if="error" class="text-negative">{{ error }}</span>
    <div class="row justify-end">
      <q-btn flat label="清空" @click="out = { name: '', details: {} }" /><q-btn
        unelevated
        color="primary"
        label="应用输出"
        :disable="!!error"
        @click="apply"
      />
    </div>
  </div>
</template>
<script setup>
import { computed, ref } from "vue";
import Choice from "../common/ButtonGroup.vue";
import VariableList from "../common/varinput/VariableList.vue";
import { validateVariableName } from "js/common/variableValidator";
import { names } from "js/composer/workflow/variables";
const props = defineProps({ action: Object });
const emit = defineEmits(["apply"]);
const action = { ...props.action };
const spec =
  action.subCommands?.find((s) => s.value === action.subCommand)?.outputs ||
  action.outputs ||
  {};
const out = ref({
  name: action.outputVariable?.name || "",
  details: { ...action.outputVariable?.details },
});
const mode = ref(action.asyncMode),
  callback = ref(action.callbackFunc || "");
function paths(obj, path = "") {
  if (!obj || typeof obj !== "object") return [];
  const keys = Object.keys(obj).filter(
    (k) =>
      !["label", "suggestName", "placeholder", "typeName"].includes(k) &&
      typeof obj[k] === "object"
  );
  if (!keys.length) return path ? [{ ...obj, path }] : [];
  return keys.flatMap((k) =>
    paths(
      obj[k],
      Array.isArray(obj) ? path + "[" + k + "]" : path ? path + "." + k : k
    )
  );
}
const fields = paths(spec.structure);
const error = computed(() => {
  const all = names(out.value);
  if (new Set(all).size !== all.length) return "请使用不同的输出名称";
  if (mode.value === "then" && all.length && !callback.value)
    return "请填写回调名称";
  if (mode.value === "then" && callback.value) all.push(callback.value);
  return all.map((v) => validateVariableName(v).error).find(Boolean);
});
function apply() {
  const details = Object.fromEntries(
    Object.entries(out.value.details).filter(([, v]) => v)
  );
  emit("apply", {
    outputVariable: { name: out.value.name, details },
    asyncMode: mode.value,
    callbackFunc: mode.value === "then" ? callback.value : undefined,
  });
}
</script>
