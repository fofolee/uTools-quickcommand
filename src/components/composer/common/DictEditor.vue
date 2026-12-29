<template>
  <component
    :is="!!label ? 'BorderLabel' : 'div'"
    :label="label"
    :icon="icon"
    :model-value="isCollapse"
  >
    <div class="dict-editor">
      <div
        v-for="(item, index) in allItems"
        :key="`${item.type}-${index}`"
        class="dict-row"
      >
        <div class="key-cell">
          <template v-if="item.type === 'fixed'">
            <q-input
              :model-value="item.key"
              :label="getKeyLabel(item.key)"
              dense
              filled
              readonly
              disable
            >
              <template v-slot:prepend>
                <q-icon name="lock" />
              </template>
            </q-input>
          </template>
          <template v-else>
            <q-input
              v-if="options?.optionKeys"
              :model-value="item.key"
              label="名称"
              dense
              filled
              @update:model-value="(val) => handleInput(val, index)"
            >
              <template v-slot:prepend>
                <q-icon name="code" />
              </template>
              <template v-slot:append>
                <q-btn dense flat icon="menu">
                  <q-menu>
                    <q-list dense>
                      <q-item
                        v-for="opt in normalizedOptionKeys"
                        :key="opt.value"
                        clickable
                        v-close-popup
                        @click="handleSelect(opt, index)"
                      >
                        <q-item-section>
                          {{ getKeyLabel(opt) }}
                        </q-item-section>
                      </q-item>
                    </q-list>
                  </q-menu>
                </q-btn>
              </template>
            </q-input>
            <q-input
              v-else
              :model-value="item.key"
              label="名称"
              dense
              filled
              @update:model-value="(val) => handleInput(val, index)"
            >
              <template v-slot:prepend>
                <q-icon name="code" />
              </template>
            </q-input>
          </template>
        </div>
        <div class="value-cell">
          <VariableInput
            :model-value="item.value"
            label="值"
            icon="code"
            class="col-grow"
            @update:model-value="(val) => updateItemValue(val, index)"
          />
        </div>
        <button
          type="button"
          v-if="item.type !== 'fixed' && !options?.disableAdd"
          class="remove-entry"
          aria-label="移除此项"
          @click="removeItem(index)"
        >
          <q-icon name="close" />
        </button>
      </div>
      <button
        type="button"
        v-if="!options?.disableAdd"
        class="jump add-entry"
        :disabled="allItems.some((item) => !item.key)"
        @click="addItem"
      >
        <q-icon name="add" /> 添加一项
      </button>
    </div>
  </component>
</template>

<script>
import { defineComponent } from "vue";
import { newVarInputVal } from "js/composer/varInputValManager";
import VariableInput from "components/composer/common/VariableInput.vue";
import BorderLabel from "components/composer/common/BorderLabel.vue";

export default defineComponent({
  name: "DictEditor",
  components: {
    VariableInput,
    BorderLabel,
  },
  props: {
    modelValue: {
      type: Object,
      default: () => ({}),
    },
    options: {
      type: Object,
      default: () => ({}),
    },
    label: {
      type: String,
      default: "",
    },
    icon: {
      type: String,
      default: "",
    },
    placeholder: {
      type: String,
      default: "",
    },
    isCollapse: {
      type: Boolean,
      default: true,
    },
  },
  emits: ["update:modelValue"],
  computed: {
    modelEntries() {
      return Object.entries(this.modelValue || {});
    },
    fixedItems() {
      const fixedKeys = this.normalizeKeys(this.options?.fixedKeys || []);
      return fixedKeys.map((key) => ({
        type: "fixed",
        key: key.value,
        value:
          this.modelEntries.find(([k]) => k === key.value)?.[1] ||
          newVarInputVal("str"),
      }));
    },
    localItems() {
      return this.modelEntries
        .filter(
          ([key]) =>
            !this.normalizeKeys(this.options?.fixedKeys || []).some(
              (k) => k.value === key
            )
        )
        .map(([key, value]) => ({
          type: "editable",
          key,
          value,
        }));
    },
    allItems() {
      const items = [...this.fixedItems, ...this.localItems];
      if (!items.length && !this.options?.disableAdd)
        items.push({ type: "editable", key: "", value: newVarInputVal("str") });
      return items;
    },
    normalizedOptionKeys() {
      return this.normalizeKeys(this.options?.optionKeys || []);
    },
  },
  methods: {
    normalizeKeys(keys) {
      return keys.map((key) =>
        typeof key === "string" ? { value: key, label: key } : key
      );
    },
    getKeyLabel(key) {
      if (typeof key === "object") return key.label;
      const allKeys = [
        ...this.normalizeKeys(this.options?.fixedKeys || []),
        ...this.normalizedOptionKeys,
      ];
      return allKeys.find((k) => k.value === key)?.label || key;
    },
    updateItemValue(val, index) {
      const item = this.allItems[index];
      const dict = { ...this.modelValue };
      dict[item.key] = val;
      this.$emit("update:modelValue", dict);
    },
    addItem() {
      if (this.options?.disableAdd) return;
      const dict = { ...this.modelValue };
      dict[""] = newVarInputVal("str");
      this.$emit("update:modelValue", dict);
    },
    removeItem(index) {
      const item = this.allItems[index];
      const dict = { ...this.modelValue };
      delete dict[item.key];

      this.$emit("update:modelValue", dict);
    },
    handleInput(val, index) {
      const item = this.allItems[index];
      if (Object.hasOwn(this.modelValue || {}, val) && val !== item.key) return;
      const entries = this.modelEntries.map(([key, v]) => [
        key === item.key ? val : key,
        v,
      ]);
      if (!entries.length) entries.push([val, item.value]);
      this.$emit("update:modelValue", Object.fromEntries(entries));
    },
    handleSelect(val, index) {
      this.handleInput(val?.value ?? val, index);
    },
  },
});
</script>

<style scoped>
.dict-editor {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dict-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--edge);
  border-radius: 10px;
  background: var(--base);
  align-items: center;
}
.key-cell,
.value-cell {
  min-width: 0;
}
.value-cell {
  grid-column: 1/-1;
  grid-row: 2;
}
.remove-entry {
  grid-row: 1;
  grid-column: 2;
  padding: 5px;
  color: var(--sub);
}
.remove-entry:hover {
  color: #df4159;
}
.add-entry {
  width: 100%;
}
</style>
