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
        v-if="macPickerMode(n.op)"
        :key="n.id + n.op"
        :node="n"
        @apply="applyPick"
      />
      <template v-for="{ f, i } of mainFields" :key="n.op + i">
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
      <button
        type="button"
        v-if="extraFields.length"
        class="jump line"
        :aria-expanded="advanced"
        @click="advanced = !advanced"
      >
        <q-icon :name="advanced ? 'expand_less' : 'chevron_right'" />高级设置
        <small class="ellipsis" v-if="!advanced">{{ summary }}</small>
      </button>
      <template v-if="advanced">
        <Field
          v-for="{ f, i } in extraFields"
          :key="n.op + i"
          :f="f"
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
        @select="applyPick({ 1: $event })"
      />
      <small v-if="!schema.length && !hint">此操作无需参数</small>
    </template>
  </div>
</template>
<script setup>
import { macPickerMode } from "js/composer/canvas/macPicker";
import MacElementPicker from "./MacElementPicker.vue";
import MacControls from "./MacControls.vue";
import Picker from "./Picker.vue";
import ScriptField from "./ScriptField.vue";
import { computed, ref, watch } from "vue";
import { editors } from "js/composer/cardComponents";
import ListField from "./ListField.vue";
import Field from "./Field.vue";
import { fields, definitionFor, defaults } from "js/composer/catalog";

const props = defineProps({ draft: Object });
const n = computed(() => props.draft);

const definition = computed(() => definitionFor(props.draft));
const sub = computed(() =>
  definition.value?.subCommands?.find((s) => s.value === n.value.op)
);
const hint = computed(() => sub.value?.hint || definition.value?.description);
const schema = computed(() => fields(definition.value, props.draft.op));
const advanced = ref(false);
watch(
  () => [n.value.id, n.value.op],
  () => {
    advanced.value = false;
  }
);
const extra = computed(
  () =>
    ({
      clickElement: [1, 2, 4, 5, 6],
      waitElement: [1, 2, 4],
      fillInput: [1, 4],
      pressButton: [2, 3],
      clickRow: [1],
    }[macPickerMode(n.value.op)] || [])
);
const indexed = computed(() => schema.value.map((f, i) => ({ f, i })));
const mainFields = computed(() =>
  indexed.value.filter(({ i }) => !extra.value.includes(i))
);
const extraFields = computed(() =>
  indexed.value.filter(({ i }) => extra.value.includes(i))
);
const summary = computed(() =>
  extraFields.value
    .map(({ f, i }) => {
      const input = n.value.inputs[i];
      if (input && !["literal", "omit"].includes(input.type))
        return f.label.split("（")[0] + "引用";
      const v = input?.value ?? f.defaultValue;
      if (!v) return "";
      if (f.component === "CheckButton") return f.label.split("（")[0];
      if (f.component === "NumberInput") return "第 " + v + " 个";
      return f.options?.find?.((option) => option.value === v)?.label || v;
    })
    .filter(Boolean)
    .join(" · ")
);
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
  if (
    n.value.op === "quickcomposer.macos.tools.pressButton" &&
    fields[1] != null &&
    n.value.inputs[3]?.type !== "reference"
  )
    set(3, { type: "literal", value: false });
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
  if (n.op === op) return;
  const previous = schema.value;
  const mac = op.startsWith("quickcomposer.macos.");
  if (definition.value.useParentDefinition) n.definition = definition.value.value;
  const keep =
    /^quickcomposer\.data\.(array|object)\./.test(n.op) && n.inputs[0];
  n.op = op;
  if (definition.value.subCommands?.some((s) => s.asyncMode))
    n.wait = sub.value?.asyncMode || definition.value.asyncMode;
  delete n.original;
  n.inputs = defaults(definition.value, op).map((v, i) => {
    if (mac) {
      const f = schema.value[i];
      const old = previous.findIndex(
        (item) => item.label === f.label && item.component === f.component
      );
      return n.inputs[old] ?? v;
    }
    return i < (definition.value.config || []).length ||
      (i === 0 && keep && schema.value[0]?.component === "VariableInput")
      ? n.inputs[i]
      : v;
  });
  n.fields = [];
  if (n.output)
    n.output.label =
      definition.value.subCommands.find((s) => s.value === op)?.outputs
        ?.label || "结果";
}
</script>
