<template>
  <q-card
    :flat="embedded"
    class="variables"
    :class="{ standalone: !embedded, embedded, 'bg-transparent': embedded }"
  >
    <div class="row items-center variable-head">
      <h3 class="text-subtitle2 q-ma-none">用户变量</h3>
      <span v-if="embedded" class="count">{{ allUserData.length }}</span>
      <q-space />
      <q-btn
        :size="embedded ? '12px' : undefined"
        flat
        dense
        icon="add"
        label="添加变量"
        color="primary"
        @click="startAdding"
      />
      <q-btn
        v-if="embedded && allUserData.length"
        unelevated
        size="12px"
        color="primary"
        label="保存变量"
        @click="saveUserData"
      />
    </div>
    <p v-pre>
      在脚本中使用
      {{usr:变量名}} 引用。开启「仅本机」后，变量值只保存在当前设备。
    </p>
    <form
      v-if="adding"
      @submit.prevent="addUserData"
      class="draft"
      ref="draftForm"
    >
      <div class="row no-wrap q-gutter-x-sm">
        <q-input
          outlined
          dense
          autofocus
          class="col"
          v-model.trim="draft.id"
          label="变量名"
        />
        <q-input
          outlined
          dense
          class="col"
          v-model="draft.value"
          label="变量值"
        />
      </div>
      <div class="row items-center q-mt-sm">
        <q-toggle dense v-model="draft.isNative" label="仅本机" />
        <q-space />
        <q-btn flat dense label="取消" @click="adding = false" />
        <q-btn flat dense color="primary" label="添加" type="submit" />
      </div>
    </form>
    <div v-if="!allUserData.length && !adding" class="empty">暂无用户变量</div>
    <div
      class="row items-center no-wrap q-mt-sm"
      v-for="item in allUserData"
      :key="item.id"
    >
      <q-input
        dense
        outlined
        class="col"
        :label="item.id"
        v-model="item.value"
        placeholder="本机未设置"
      />
      <q-toggle dense class="q-mx-md" v-model="item.isNative" label="仅本机" />
      <q-btn
        v-if="showInsertBtn"
        flat
        round
        dense
        color="primary"
        icon="send"
        aria-label="插入变量"
        @click="insertText(`{{usr:${item.id}}}`)"
      />
      <DeleteButton
        title="删除变量"
        @click="delUserData(item.id)"
      />
    </div>
    <div v-if="!embedded" class="row justify-end q-mt-md">
      <q-btn flat label="关闭" v-close-popup />
      <q-btn
        v-if="allUserData.length"
        unelevated
        color="primary"
        label="保存变量"
        @click="saveUserData"
      />
    </div>
  </q-card>
</template>
<script>
import DeleteButton from "components/common/DeleteButton.vue";
import { dbManager } from "js/utools.js";
export default {
  components: { DeleteButton },
  emits: ["insertText"],
  data() {
    return {
      adding: false,
      draft: { id: "", value: "", isNative: true },
      allUserData: [],
    };
  },
  props: {
    embedded: Boolean,
    showInsertBtn: Boolean,
  },
  mounted() {
    this.allUserData = dbManager.userData.all();
  },
  methods: {
    startAdding() {
      this.adding = true;
      this.$nextTick(() => {
        this.$refs.draftForm?.scrollIntoView({ block: "nearest" });
      });
    },
    saveUserData() {
      const saved = this.allUserData.every((item) =>
        dbManager.userData.put(item.value, item.id, item.isNative)
      );
      if (!saved) return quickcommand.showMessageBox("变量保存失败", "error");
      quickcommand.showMessageBox("变量已保存");
    },
    delUserData(id) {
      quickcommand.showConfirmBox("删除后不可恢复").then(() => {
        dbManager.userData.del(id);
        this.allUserData = this.allUserData.filter((item) => item.id !== id);
      });
    },
    insertText(text) {
      this.$emit("insertText", text);
    },
    addUserData() {
      const { id, value, isNative } = this.draft;
      if (!/^\w+$/.test(id))
        return quickcommand.showMessageBox(
          "变量名只能包含英文字母、数字和下划线",
          "error"
        );
      if (this.allUserData.some((item) => item.id === id))
        return quickcommand.showMessageBox("变量名重复", "error");
      if (!dbManager.userData.put(value, id, isNative))
        return quickcommand.showMessageBox("变量保存失败", "error");
      this.allUserData.push({ id, value, isNative });
      this.draft = { id: "", value: "", isNative: true };
      this.adding = false;
    },
  },
};
</script>
<style scoped>
.variables {
  font-size: 13px;
}
.standalone {
  width: 520px;
  padding: 20px;
  border-radius: 16px;
}
.empty,
.draft {
  border-radius: 12px;
  padding: 14px;
  background: color-mix(in srgb, currentColor 4%, transparent);
}
.empty {
  text-align: center;
  opacity: 0.7;
}
.standalone p {
  font-size: 12px;
  opacity: 0.7;
}
.embedded .variable-head {
  position: sticky;
  top: -12px;
  z-index: 2;
  background: var(--utools-bg-color);
  gap: 6px;
  padding-block: 3px;
}
.count {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  background: var(--wash);
}
.embedded .draft,
.embedded :deep(input) {
  scroll-margin-top: 42px;
}
.embedded .empty,
.embedded .draft {
  padding: 9px;
  border-radius: 8px;
  font-size: 12px;
}
.embedded :deep(.q-btn) {
  font-size: 12px;
  border-radius: 7px;
}
.embedded :deep(.q-toggle) {
  font-size: 12px;
}
</style>
