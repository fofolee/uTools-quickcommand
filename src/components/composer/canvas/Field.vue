<template>
  <div
    v-if="
      !standard &&
      (custom ||
        input.custom ||
        ['template', 'reference'].includes(input.type) ||
        (input.type === 'expression' && f.component !== 'FunctionInput'))
    "
    class="stack"
  >
    <Binding
      :label="label"
      :model-value="input"
      @update:model-value="update({ ...$event, custom: true })"
      multiline
    />
    <button class="jump" @click="restore">返回默认控件</button>
  </div>
  <CommandPicker
    v-else-if="f.component === 'CommandPicker'"
    :model-value="modelValue"
    @update:model-value="update"
  />
  <div v-else-if="f.component === 'OptionEditor'" class="stack">
    <b v-if="f.label">{{ f.label }}</b>
    <Field
      v-for="(child, key) in f.options"
      :key="key"
      :f="child"
      :fallback="key"
      :model-value="modelValue?.value?.[key]"
      @update:model-value="
        update({
          type: 'object',
          value: { ...modelValue?.value, [key]: $event },
        })
      "
    />
  </div>
  <div v-else-if="choices" class="stack">
    <div class="line">
      <b>{{ label }}</b
      ><q-space /><VariableMenu
        v-if="upstream.length"
        label="引用"
        :aria-label="label + '使用引用'"
        :ports="upstream"
        @select="update"
      />
      <button class="jump" @click="custom = true">切换类型</button>
    </div>
    <div class="switcher" :aria-label="label">
      <button
        v-for="c in choices"
        :key="String(c.value)"
        :aria-pressed="active(c.value)"
        :class="{ on: active(c.value) }"
        @click="toggle(c.value)"
      >
        <q-icon
          :name="
            multi
              ? active(c.value)
                ? 'check_box'
                : 'check_box_outline_blank'
              : active(c.value)
              ? 'radio_button_checked'
              : 'radio_button_unchecked'
          "
        />{{ c.label }}
        <q-tooltip :delay="350">{{ c.tooltip || f.placeholder }}</q-tooltip>
      </button>
    </div>
  </div>
  <Binding
    v-else-if="standard"
    :label="label"
    :model-value="input"
    :placeholder="f.placeholder"
    :multiline="f.multiline || f.type === 'textarea'"
    @update:model-value="update"
    ><InputTools
      v-if="f.component === 'VariableInput' && f.options"
      :options="f.options"
      @emit-value="
        (kind, value) => update(fromOption(newVarInputVal(kind, value)))
      "
  /></Binding>
  <div v-else class="stack">
    <div class="line">
      <b>{{ f.label || f.topLabel || fallback }}</b
      ><q-space />
      <VariableMenu
        v-if="upstream.length"
        label="引用"
        :aria-label="label + '使用引用'"
        :ports="upstream"
        @select="update"
      />
      <button class="jump" @click="custom = true">切换类型</button>
    </div>
    <ParamImporter
      :config="
        f.component === 'DictEditor'
          ? { ...f, label: '' }
          : f.component === 'ArrayEditor'
          ? { ...f, topLabel: '' }
          : f
      "
      :model-value="
        modelValue && modelValue.type !== 'omit' && input.value != null
          ? toOption(input)
          : undefined
      "
      @update:model-value="update(fromOption($event))"
    />
  </div>
</template>
<script setup>
import { computed, inject, ref } from "vue";
import InputTools from "components/composer/common/varinput/InputTools.vue";
import { newVarInputVal } from "js/composer/varInputValManager";
import CommandPicker from "./CommandPicker.vue";
import Binding from "./Binding.vue";
import VariableMenu from "./VariableMenu.vue";
import ParamImporter from "components/composer/param/ParamImporter.vue";
import { fromOption, toOption } from "js/composer/core/legacy";
import { literal, expression } from "js/composer/core/document";
const props = defineProps({ f: Object, fallback: String, modelValue: Object });
const emit = defineEmits(["update:modelValue"]);
const update = (v) => emit("update:modelValue", v);
const upstream = inject("upstream", ref([]));
const custom = ref(false);
const label = computed(
  () => props.f.label || props.f.topLabel || props.fallback
);
const standard = computed(() =>
  ["VariableInput", "NumberInput", "QInput"].includes(props.f.component)
);
function restore() {
  custom.value = false;
  if (
    !input.value.custom &&
    !["template", "reference", "expression"].includes(input.value.type)
  )
    return;
  update(
    props.f.defaultValue == null
      ? { type: "omit" }
      : fromOption(props.f.defaultValue)
  );
}
const input = computed(() => {
  const f = props.f;
  if (
    props.modelValue?.type !== "omit" &&
    props.modelValue?.value !== null &&
    props.modelValue
  )
    return props.modelValue;
  if (f.defaultValue != null) return fromOption(f.defaultValue);
  if (f.component === "NumberInput") return literal(f.min ?? 0);
  if (f.disableToggleType) return expression("");
  return literal("");
});
const multi = computed(
  () => props.f.multiple || props.f.component === "CheckGroup"
);
const choices = computed(() => {
  const f = props.f;

  if (f.component === "CheckButton")
    return [
      { value: true, label: "开启" },
      { value: false, label: "关闭" },
    ];
  if (
    ["ButtonGroup", "CheckGroup", "QSelect"].includes(f.component) &&
    Array.isArray(f.options) &&
    f.options.length <= 7 &&
    !f.useInput
  )
    return f.options.map((c) =>
      typeof c === "object" ? c : { value: c, label: c }
    );
  return null;
});
const values = computed(() =>
  input.value.type === "array"
    ? input.value.value.map((v) => v.value)
    : Array.isArray(input.value.value)
    ? input.value.value
    : []
);
function active(v) {
  return multi.value ? values.value.includes(v) : input.value.value === v;
}
function toggle(v) {
  update(
    literal(
      !multi.value
        ? v
        : active(v)
        ? values.value.filter((x) => x !== v)
        : [...values.value, v]
    )
  );
}
</script>
<style scoped>
.switcher button {
  white-space: normal;
  min-width: 64px;
}
</style>
