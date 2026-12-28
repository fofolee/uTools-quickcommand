<template>
  <q-btn
    flat
    dense
    class="browse"
    aria-label="选择文件"
    size="sm"
    @click="handleFileOpen"
  >
    <q-icon name="folder_open" size="17px" /><span>浏览</span
    ><q-tooltip>选择文件</q-tooltip>
  </q-btn>
</template>

<script>
import { defineComponent } from "vue";

export default defineComponent({
  name: "FileSelector",
  props: {
    dialog: {
      type: Object,
      required: true,
    },
  },
  emits: ["emitValue"],
  methods: {
    handleFileOpen() {
      let { type, options } = window.lodashM.cloneDeep(this.dialog);
      if (!type) type = "open";
      if (type === "open") {
        const files = utools.showOpenDialog(options);
        if (!files) return;
        if (files.length > 1) {
          this.$emit("emitValue", "var", files);
        } else if (files.length === 1) {
          this.$emit("emitValue", "str", files[0]);
        }
      } else {
        const file = utools.showSaveDialog(options);
        if (!file) return;
        this.$emit("emitValue", "str", file);
      }
    },
  },
});
</script>

<style scoped>
.browse.q-btn {
  color: var(--blue, var(--q-primary));
  background: var(--wash, #5280ed15);
  border-radius: 8px;
  padding: 4px 8px;
  max-width: none;
}
.browse span {
  font-size: 12px;
  margin-left: 4px;
}
</style>
