<template>
  <q-btn
    flat
    dense
    icon="data_object"
    label="变量"
    aria-label="插入变量"
    class="special-var-btn"
  >
    <q-icon name="expand_more" size="16px" />
    <q-menu
      class="variable-picker"
      max-height="80vh"
      no-refocus
      v-model="open"
      :offset="[0, 5]"
      @before-show="query = ''"
    >
      <div class="variables">
        <q-input
          v-model="query"
          dense
          borderless
          autofocus
          clearable
          placeholder="搜索变量，例如剪贴板、js"
          aria-label="搜索变量"
          @keydown.enter="chooseFirst"
        >
          <template #prepend><q-icon name="search" size="18px" /></template>
        </q-input>
        <div class="choices">
          <section v-for="group in groups" :key="group.title">
            <h6>{{ group.title }}</h6>
            <button
              v-for="row in group.rows"
              :key="row.item.name"
              @click="choose(row)"
            >
              <span>
                {{ row.title }}
                <small v-if="row.note" :class="{ warning: row.unmatched }">{{
                  row.note
                }}</small>
              </span>
              <code>{{ row.preview }}</code>
            </button>
          </section>
          <p v-if="!groups.length">没有匹配的变量</p>
        </div>
        <footer>
          输入 <kbd>{{ "{{" }}</kbd> 补全 · 下划线部分可编辑 · 运行时自动替换
        </footer>
      </div>
    </q-menu>
  </q-btn>
  <q-dialog no-refocus v-model="showUserData">
    <UserData :show-insert-btn="true" @insert-text="insert" />
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, ref } from "vue";
import UserData from "components/popup/UserData.vue";
import { searchVariables } from "js/editorVariables";
import specialVars from "js/options/specialVars.js";

const props = defineProps({ context: { type: Object, required: true } });
const emit = defineEmits(["insert"]);
const open = ref(false);
const query = ref("");
const showUserData = ref(false);
const groups = computed(() => searchVariables(props.context, query.value));
function chooseFirst(event) {
  if (event.isComposing || !query.value?.trim() || !groups.value.length) return;
  event.preventDefault();
  choose(groups.value[0].rows[0]);
}
function choose(row) {
  open.value = false;
  if (row.item === specialVars.userData) showUserData.value = true;
  else insert(row.label);
}
function insert(label) {
  showUserData.value = false;
  if (label) nextTick(() => emit("insert", label));
}
</script>

<style scoped>
:global(.q-menu.variable-picker) {
  border-radius: 12px;
}
.special-var-btn {
  flex: none;
}
.body--dark .variables {
  background: color-mix(in srgb, var(--utools-bg-color) 94%, white);
}
.variables {
  --menu-field-bg: transparent;
  --line: color-mix(in srgb, currentColor 12%, transparent);
  width: min(390px, 94vw);
  max-height: min(450px, 77vh);
  display: flex;
  flex-direction: column;
  color: var(--utools-font-color);
}
.q-field,
footer {
  padding: 2px 14px;
}
.q-field {
  border-bottom: 1px solid var(--line);
}
.choices {
  overflow: auto;
  padding: 0 6px 6px;
}
h6,
footer,
p {
  font: inherit;
  font-size: 12px;
  opacity: 0.72;
  margin: 0;
  padding: 9px;
}
h6 {
  font-weight: 600;
}
footer {
  border-top: 1px solid var(--line);
  padding: 9px 14px;
}
.choices button {
  background: transparent;
  border: none;
  border-radius: 8px;
  width: 100%;
  padding: 8px 9px;
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  text-align: left;
  color: inherit;
  cursor: pointer;
  font-size: 13px;
}
.choices button:hover,
.choices button:focus-visible {
  background: color-mix(in srgb, var(--q-primary) 10%, transparent);
}
small {
  display: block;
  margin-top: 3px;
  opacity: 0.72;
  font-size: 11px;
}
.warning {
  opacity: 1;
  color: color-mix(in srgb, #e79229 65%, currentColor);
}
code {
  font-size: 12px;
  padding: 3px 6px;
  border-radius: 5px;
  color: color-mix(in srgb, var(--q-primary) 65%, currentColor);
  background: color-mix(in srgb, var(--q-primary) 10%, transparent);
}
</style>
