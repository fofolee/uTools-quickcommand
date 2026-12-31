<template>
  <div class="flow-note" @click.stop>
    <div class="line">
      <q-icon name="sticky_note_2" />备注<q-space />
      <button class="nodrag" aria-label="删除备注" @click="deleteNote(note.id)">
        <q-icon name="delete_outline" />
      </button>
    </div>
    <textarea
      ref="field"
      class="nodrag nowheel nopan"
      aria-label="备注内容"
      placeholder="写下说明或待办…"
      :value="note.text"
      @input="edit"
      @blur="editing = false"
      @keydown.stop
    />
  </div>
</template>
<script setup>
import { inject, ref, onMounted } from "vue";
const props = defineProps({ note: Object });
const { deleteNote, newNote, editNote } = inject("flowNotes");
const field = ref();
let editing = false;
function edit(e) {
  editNote(props.note.id, e.target.value, !editing);
  editing = true;
}
onMounted(() => {
  if (newNote.value !== props.note.id) return;
  newNote.value = null;
  field.value.focus();
});
</script>
<style scoped>
.flow-note {
  flex: none;
  width: 220px;
  height: 144px;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, #dbab24 45%, var(--edge));
  background: color-mix(in srgb, #f7cf55 22%, var(--base));
  color: var(--ink);
  border-radius: 10px;
  box-shadow: 0 3px 10px #49360c12;
}
.flow-note:focus-within {
  border-color: #d8a321;
}
.line {
  font-weight: 600;
  font-size: 12px;
  height: 26px;
}
.flow-note button {
  padding: 3px;
}
.flow-note textarea {
  display: block;
  background: transparent;
  border: 0;
  outline: none;
  color: inherit;
  resize: none;
  width: 100%;
  height: 96px;
  line-height: 1.5;
  font-size: 13px;
  user-select: text;
  padding: 4px 0;
}
</style>
