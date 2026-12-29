<template>
  <q-btn
    flat
    dense
    icon="history"
    :label="compact ? '' : '历史'"
    aria-label="历史对话"
    @click="query = ''"
  >
    <q-menu
      anchor="top right"
      self="bottom right"
      :offset="[0, 6]"
      @keydown.esc.stop
    >
      <div class="history-panel">
        <q-input
          dense
          borderless
          v-model="query"
          :debounce="120"
          placeholder="搜索历史对话"
          class="q-px-sm"
        >
          <template #prepend><q-icon name="search" size="18px" /></template>
        </q-input>
        <div v-if="!matches.length" class="q-pa-md text-grey">
          暂无匹配的对话
        </div>
        <q-virtual-scroll
          v-else
          :key="query"
          :items="matches"
          :virtual-scroll-item-size="54"
          style="max-height: 264px"
          v-slot="{ item }"
        >
          <q-item
            :key="item.id"
            dense
            clickable
            :active="active === item.id"
            @click="$emit('select', item.id)"
            v-close-popup
          >
            <q-item-section>
              <q-item-label class="ellipsis">{{ item.title }}</q-item-label>
              <q-item-label caption>{{
                new Date(item.updatedAt).toLocaleString()
              }}</q-item-label>
            </q-item-section>
            <q-btn
              dense
              round
              flat
              size="xs"
              icon="edit"
              aria-label="重命名"
              @click.stop="edit(item)"
            />
            <DeleteButton
              title="删除对话"
              @click.stop="edit(item, true)"
            />
          </q-item>
        </q-virtual-scroll>
      </div>
    </q-menu>
  </q-btn>
</template>
<script>
import DeleteButton from "components/common/DeleteButton.vue";
export default {
  components: { DeleteButton },
  props: { items: Array, active: String, compact: Boolean },
  emits: ["select", "rename", "remove"],
  data: () => ({ query: "" }),
  computed: {
    matches() {
      const query = this.query.trim().toLowerCase();
      return query
        ? this.items.filter((i) => i.title.toLowerCase().includes(query))
        : this.items;
    },
  },
  methods: {
    edit(item, remove = false) {
      this.$q
        .dialog({
          title: remove ? "删除这段对话？" : "重命名对话",
          ...(remove
            ? { message: item.title + "（同时清除此对话的本机草稿、检查点和缓存）" }
            : { prompt: { model: item.title, isValid: (s) => !!s.trim() } }),
          cancel: "取消",
          ok: remove ? "删除" : "保存",
        })
        .onOk((value) =>
          remove
            ? this.$emit("remove", item.id)
            : this.$emit("rename", item.id, value.trim())
        );
    },
  },
};
</script>
<style scoped>
.history-panel {
  width: 292px;
  max-height: 320px;
  overflow: auto;
  padding: 6px;
  background: var(--utools-bg-color);
}
.history-panel .q-item {
  padding: 9px 8px;
  align-items: center;
  border-radius: 8px;
  font-size: 13px;
}
</style>
