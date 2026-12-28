<template>
  <div class="stack">
    <component
      v-if="editor"
      :is="editor"
      v-bind="definition.componentProps || {}"
      :model-value="adapter"
      @update:model-value="updateExtension"
    />
    <template v-else-if="n.kind === 'extension'"
      ><label>表达式<textarea v-model="n.expression" rows="4" /></label
    ></template>
    <template v-else>
      <select
        v-if="definition?.subCommands"
        aria-label="操作方式"
        :value="n.op"
        @change="select($event.target.value)"
      >
        <option
          v-for="s in definition.subCommands"
          :key="s.value"
          :value="s.value"
        >
          {{ s.label }}
        </option>
      </select>
      <Field
        v-for="(f, i) of schema"
        :key="n.op + i"
        :f="f"
        :fallback="'参数 ' + (i + 1)"
        :model-value="n.inputs[i]"
        @update:model-value="set(i, $event)"
      />
      <small v-if="!schema.length">此操作无需参数</small>
    </template>
  </div>
</template>
<script setup>
import { computed } from "vue";
import * as editors from "js/composer/cardComponents";
import Field from "./Field.vue";
import { fields, lookup, defaults } from "../catalog";

const props = defineProps({ draft: Object });
const n = computed(() => props.draft);

const definition = computed(() =>
  lookup(props.draft.definition || props.draft.op)
);
const schema = computed(() => fields(definition.value, props.draft.op));
const editor = computed(
  () => props.draft.kind === "extension" && editors[definition.value?.component]
);
const adapter = computed(() => ({
  ...definition.value,
  ...props.draft.settings,
  id: props.draft.id,
  code: props.draft.expression,
}));
function updateExtension(data) {
  const { code, argvs, subCommand } = data;
  const settings = { argvs, subCommand };
  if (
    props.draft.expression === code &&
    props.draft.settings.argvs === settings.argvs
  )
    return;
  n.value.settings = settings;
  n.value.expression = code;
}
function set(i, v) {
  delete n.value.original;
  while (n.value.inputs.length < i) n.value.inputs.push({ type: "omit" });
  n.value.inputs[i] = v;
}
function select(op) {
  const n = props.draft;
  n.op = op;
  delete n.original;
  n.inputs = defaults(definition.value, op).map((v, i) =>
    i < (definition.value.config || []).length ? n.inputs[i] : v
  );
  n.fields = [];
  if (n.output)
    n.output.label =
      definition.value.subCommands.find((s) => s.value === op)?.outputs
        ?.label || "结果";
}
</script>
