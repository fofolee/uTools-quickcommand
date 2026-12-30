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
      ><ScriptField v-model="n.expression"
    /></template>
    <template v-else>
      <Picker
        v-if="definition?.subCommands"
        label="操作方式"
        icon="bolt"
        :options="definition.subCommands"
        :model-value="n.op"
        @update:model-value="select"
      />
      <small v-if="hint">{{ hint }}</small>
      <MacElementPicker
        v-if="
          /^quickcomposer\.macos\.tools\.(pressButton|waitElement|clickElement|fillInput|clickRow)$/.test(
            n.op
          )
        "
        :key="n.id + n.op"
        :node="n"
        @apply="applyPick"
      />
      <template v-for="(f, i) of schema" :key="n.op + i">
        <ListField
          v-if="f.layout"
          :f="f"
          :input="n.inputs[i]"
          :source="n.inputs[0]"
          @update="set(i, $event)"
        />
        <Field
          v-else
          :f="f"
          :fallback="'参数 ' + (i + 1)"
          :model-value="n.inputs[i]"
          @update:model-value="set(i, $event)"
        />
      </template>
      <MacControls
        v-if="
          [
            'quickcomposer.macos.tools.clickMenu',
            'quickcomposer.macos.tools.pressButton',
          ].includes(n.op)
        "
        :node="n"
        @select="set(1, { type: 'literal', value: $event, wrapped: true })"
      />
      <small v-if="!schema.length && !hint">此操作无需参数</small>
    </template>
  </div>
</template>
<script setup>
import MacElementPicker from "./MacElementPicker.vue";
import MacControls from "./MacControls.vue";
import Picker from "./Picker.vue";
import ScriptField from "./ScriptField.vue";
import { computed } from "vue";
import { editors } from "js/composer/cardComponents";
import ListField from "./ListField.vue";
import Field from "./Field.vue";
import { fields, lookup, defaults } from "js/composer/catalog";

const props = defineProps({ draft: Object });
const n = computed(() => props.draft);

const definition = computed(() =>
  lookup(props.draft.definition || props.draft.op)
);
const sub = computed(() =>
  definition.value?.subCommands?.find((s) => s.value === n.value.op)
);
const hint = computed(() => sub.value?.hint || definition.value?.description);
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
  const { code, argvs, subCommand, summary } = data;
  const settings = { argvs, subCommand, summary };
  if (
    props.draft.expression === code &&
    props.draft.settings.argvs === settings.argvs
  )
    return;
  n.value.settings = settings;
  n.value.expression = code;
}
function applyPick(fields) {
  for (const [key, value] of Object.entries(fields))
    set(Number(key), { type: "literal", value });
}
function set(i, v) {
  delete n.value.original;
  while (n.value.inputs.length < i) n.value.inputs.push({ type: "omit" });
  n.value.inputs[i] = v;
}
function select(op) {
  const n = props.draft;
  const keep =
    /^quickcomposer\.data\.(array|object)\./.test(n.op) && n.inputs[0];
  n.op = op;
  if (definition.value.subCommands?.some((s) => s.asyncMode))
    n.wait = sub.value?.asyncMode || definition.value.asyncMode;
  delete n.original;
  n.inputs = defaults(definition.value, op).map((v, i) =>
    i < (definition.value.config || []).length ||
    (i === 0 && keep && schema.value[0]?.component === "VariableInput")
      ? n.inputs[i]
      : v
  );
  n.fields = [];
  if (n.output)
    n.output.label =
      definition.value.subCommands.find((s) => s.value === op)?.outputs
        ?.label || "结果";
}
</script>
