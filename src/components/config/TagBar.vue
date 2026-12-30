<template>
  <div
    class="absolute-left tag-bar column no-wrap"
    :class="{ wide, panel: tabBarWidth === '52px' }"
    :style="{ width: tabBarWidth }"
  >
    <button
      type="button"
      class="start-entry tag-row"
      :class="{ active: startOpen }"
      :aria-pressed="startOpen"
      :style="{ height: $root.profile.denseTagBar ? '36px' : '48px' }"
      @click="$emit('update:startOpen', !startOpen)"
    >
      <span class="start-label">
        <q-icon
          v-if="!wide && tabBarWidth !== '52px'"
          name="home"
          size="16px"
        />
        <span class="ellipsis">开始</span>
        <q-icon
          v-if="wide"
          class="start-arrow"
          name="chevron_right"
          size="18px"
        />
      </span>
    </button>
    <q-scroll-area
      v-show="$root.profile.commandCardStyle !== 'mini'"
      class="col"
      :thumb-style="{ width: '2px' }"
    >
      <q-tabs
        :model-value="startOpen ? null : currentTag"
        @update:model-value="
          currentTag = $event;
          $emit('update:startOpen', false);
        "
        vertical
        switch-indicator
        :dense="$root.profile.denseTagBar"
      >
        <!-- 可拖拽标签 -->
        <draggable
          v-model="sortableTags"
          :animation="200"
          ghost-class="ghost"
          tag="div"
          :item-key="(tag) => tag"
          class="draggable-container"
          handle=".q-tab"
          @change="handleTagsChange"
        >
          <template #item="{ element }">
            <q-tab
              :name="element"
              :data-active-panel="isTagStared(element)"
              class="tag-row draggable-tag"
              :ripple="false"
            >
              <template v-if="wide">
                <span class="ellipsis" :title="element">{{ element }}</span>
                <small aria-hidden="true">{{ counts.get(element) || 0 }}</small>
              </template>
              <span v-else class="short-label" :title="element">{{
                element
              }}</span>
              <q-menu context-menu touch-position>
                <q-list dense class="q-py-xs" style="min-width: 140px">
                  <q-item
                    v-for="op in operations"
                    :key="op.name"
                    clickable
                    v-close-popup
                    :class="{ 'text-negative': op.name === '删除' }"
                    :disable="op.name === '合并' && sortableTags.length < 2"
                    @click="editTag(element, op.name)"
                  >
                    <q-item-section side
                      ><q-icon :name="op.icon" size="17px"
                    /></q-item-section>
                    <q-item-section>{{ op.name }}标签</q-item-section>
                  </q-item>
                </q-list>
              </q-menu>
            </q-tab>
          </template>
        </draggable>
        <!-- 固定标签（不可拖拽） -->
        <q-tab
          v-for="tag in fixedTags"
          :key="tag"
          :name="tag"
          :data-search-result="tag === '搜索结果'"
          :data-active-panel="isTagStared(tag)"
          class="tag-row fixed-tag"
          :ripple="false"
        >
          <template v-if="wide">
            <span class="ellipsis">{{ tag }}</span>
            <small aria-hidden="true">{{
              tag === "搜索结果" ? searchCount : counts.get(tag) || 0
            }}</small>
          </template>
          <template v-else>{{ tag }}</template>
          <q-tooltip v-if="tag === '未分类'">
            所有没有添加标签的命令都会归在未分类 <br />
            可以在新建命令时在标签一栏选择或直接键入标签名来添加标签
          </q-tooltip>
        </q-tab>
      </q-tabs>
    </q-scroll-area>
  </div>
  <q-dialog v-model="editing">
    <q-card class="q-pa-lg" style="width: 380px; border-radius: 16px">
      <strong class="text-subtitle1">{{ action }}标签「{{ source }}」</strong>
      <p class="q-my-md">
        涉及 {{ affected }} 个命令。{{
          action === "删除"
            ? "仅移除标签，保留全部命令。"
            : action === "合并"
            ? "命令将移入目标标签，重复标签会自动去重。"
            : "将同步更新所有关联命令。"
        }}
      </p>
      <q-input
        v-if="action === '重命名'"
        autofocus
        dense
        outlined
        v-model.trim="target"
        label="新标签名"
        @keyup.enter="submit"
      />
      <q-select
        v-if="action === '合并'"
        dense
        outlined
        v-model="target"
        label="合并到"
        :options="sortableTags.filter((t) => t !== source)"
      />
      <div v-if="error" class="text-negative q-mt-sm">{{ error }}</div>
      <q-card-actions align="right" class="q-mt-md q-pa-none">
        <q-btn flat label="取消" v-close-popup />
        <q-btn
          unelevated
          :label="'确认' + action"
          :color="action === '删除' ? 'negative' : 'primary'"
          @click="submit"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import draggable from "vuedraggable";
import { dbManager } from "js/utools.js";
import { useCommandManager } from "js/commandManager.js";

const FIXED_TAGS = ["未分类", "默认", "搜索结果"];
const TAG_ORDER_KEY = "cfg_tagOrder";

export default {
  name: "TagBar",
  components: {
    draggable,
  },
  emits: ["update:startOpen"],
  props: {
    startOpen: Boolean,
    searchCount: Number,
    tabBarWidth: {
      type: String,
      required: true,
    },
  },
  data() {
    return {
      commandManager: useCommandManager(),
      operations: [
        { name: "重命名", icon: "edit" },
        { name: "合并", icon: "merge" },
        { name: "删除", icon: "delete_outline" },
      ],
      editing: false,
      action: "",
      source: "",
      target: "",
      error: "",
      savedTagOrder: [], // 缓存标签顺序
    };
  },
  mounted() {
    this.$nextTick(() => {
      // 初始化时读取一次数据库
      const savedTagOrder = dbManager.getDB(TAG_ORDER_KEY);
      if (savedTagOrder.length) {
        this.savedTagOrder = savedTagOrder;
      }
      if (!this.commandManager.state.currentTag) {
        this.commandManager.changeCurrentTag(
          this.savedTagOrder[0] || this.allQuickCommandTags[0]
        );
      }
    });
  },
  computed: {
    wide() {
      return parseInt(this.tabBarWidth, 10) > 80;
    },
    counts() {
      const counts = new Map();
      for (const { tags } of Object.values(
        this.commandManager.state.allQuickCommands
      )) {
        for (const tag of new Set(tags?.length ? tags : ["未分类"])) {
          counts.set(tag, (counts.get(tag) || 0) + 1);
        }
      }
      return counts;
    },
    affected() {
      return Object.values(this.commandManager.state.allQuickCommands).filter(
        (c) => c.tags?.includes(this.source)
      ).length;
    },
    currentTag: {
      get() {
        return this.commandManager.state.currentTag;
      },
      set(value) {
        this.commandManager.state.currentTag = value;
      },
    },
    allQuickCommandTags() {
      return this.commandManager.state.allQuickCommandTags;
    },
    // 固定标签（不可拖拽）
    fixedTags() {
      return FIXED_TAGS.filter((tag) => this.allQuickCommandTags.includes(tag));
    },
    // 可拖拽标签
    sortableTags: {
      get() {
        const draggableTags = this.allQuickCommandTags.filter(
          (tag) => !FIXED_TAGS.includes(tag)
        );

        // 根据保存的顺序排序
        const orderedTags = [];
        // 先添加有序的标签
        this.savedTagOrder.forEach((tag) => {
          if (draggableTags.includes(tag)) {
            orderedTags.push(tag);
          }
        });
        // 再添加新标签
        draggableTags.forEach((tag) => {
          if (!orderedTags.includes(tag)) {
            orderedTags.push(tag);
          }
        });

        return orderedTags;
      },
      set(value) {
        // 更新内部缓存
        this.savedTagOrder = value;
        // 保存到数据库
        dbManager.putDB(value, TAG_ORDER_KEY);
      },
    },
  },
  methods: {
    editTag(tag, action) {
      this.source = tag;
      this.target = action === "重命名" ? tag : "";
      this.action = action;
      this.error = "";
      this.editing = true;
    },
    submit() {
      const { source, action } = this;
      const target = this.target.trim();
      if (
        action !== "删除" &&
        (!target ||
          target === source ||
          FIXED_TAGS.includes(target) ||
          target === "开始")
      )
        return (this.error = "请指定其他自定义标签");
      if (action === "重命名" && this.sortableTags.includes(target))
        return (this.error = "该标签已存在，请使用合并");
      if (action === "合并" && !this.sortableTags.includes(target))
        return (this.error = "请选择目标标签");
      const order = this.sortableTags.flatMap((t) =>
        t !== source ? [t] : action === "重命名" ? [target] : []
      );
      try {
        this.commandManager.changeTag(source, target);
        this.sortableTags = order;
        this.editing = false;
      } catch (e) {
        this.error = e.message;
      }
    },
    handleTagsChange(evt) {
      if (evt.moved) {
        const newOrder = [...this.sortableTags];
        // 更新内部缓存
        this.savedTagOrder = newOrder;
        // 保存到数据库
        dbManager.putDB(newOrder, TAG_ORDER_KEY);
      }
    },
    isTagStared(tag) {
      return this.commandManager.state.activatedQuickPanels.includes(tag);
    },
  },
};
</script>

<style scoped>
/* 标签栏容器样式 */
.q-tabs {
  height: auto !important;
  min-height: 100% !important;
  background: transparent !important;
}

.tag-bar :deep(.q-scrollarea__content) {
  width: 100%;
}
.tag-bar {
  z-index: 1;
  transition: width 0.25s ease;
  --tag-accent: color-mix(in srgb, var(--q-primary) 80%, #15181e);
}
.body--dark .tag-bar {
  --tag-accent: color-mix(in srgb, var(--q-primary) 65%, white);
}
.tag-bar.panel {
  bottom: auto;
}
.start-entry {
  flex: none;
  border: 0;
  background: transparent;
  cursor: pointer;
  font: inherit;
  color: inherit;
}
.start-label {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 100%;
}
.short-label {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-height: 18px;
  overflow: hidden;
}
.q-tabs--dense .short-label {
  -webkit-line-clamp: 1;
}
.tag-bar .tag-row {
  padding: 3px 5px;
  text-transform: none;
  font-size: 13px;
  opacity: 1;
}
.tag-bar :deep(.q-tab__indicator),
.tag-bar :deep(.q-focus-helper) {
  display: none;
}
.tag-bar :deep(.q-tab__content) {
  flex: 1;
  min-width: 0;
  align-self: stretch;
  height: auto;
}
.tag-bar :deep(:is(.start-label, .q-tab__content)) {
  border-radius: 9px;
  color: color-mix(in srgb, currentColor 78%, transparent);
  white-space: normal;
  overflow-wrap: anywhere;
}
.tag-bar
  .tag-row:is(:hover, :focus-visible)
  :deep(:is(.start-label, .q-tab__content)) {
  background: color-mix(in srgb, currentColor 7%, transparent);
}
.tag-bar .tag-row:focus-visible :deep(:is(.start-label, .q-tab__content)) {
  outline: 1px solid var(--q-primary);
}
.tag-bar .q-tab[data-active-panel="true"] :deep(.q-tab__content),
.tag-bar .q-tab[data-search-result="true"] :deep(.q-tab__content) {
  color: var(--tag-accent);
}
.tag-bar
  .tag-row:is(.q-tab--active, .active)
  :deep(:is(.start-label, .q-tab__content)) {
  font-weight: 600;
  color: var(--tag-accent);
  background: color-mix(in srgb, var(--q-primary) 13%, transparent);
}
.tag-bar.wide .tag-row {
  padding-inline: 7px;
}
.wide .start-label,
.wide .tag-row :deep(.q-tab__content) {
  flex-flow: row nowrap;
  gap: 7px;
  padding-inline: 13px;
}
.wide .ellipsis {
  flex: 1;
  text-align: left;
}
.start-arrow {
  flex: none;
  width: 20px;
  opacity: 0.55;
}
.wide small {
  flex: none;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  line-height: 18px;
  min-width: 20px;
  padding-inline: 4px;
  border-radius: 6px;
  color: color-mix(in srgb, currentColor 80%, transparent);
  background: color-mix(in srgb, currentColor 7%, transparent);
}
.wide .q-tab--active small {
  color: inherit;
  background: color-mix(in srgb, currentColor 12%, transparent);
}
.draggable-container:not(:empty) + .fixed-tag::before {
  content: "";
  position: absolute;
  inset: -6px 14px auto;
  border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent);
}
.draggable-container:not(:empty) {
  margin-bottom: 12px;
}
@media (max-width: 1399px) {
  .tag-bar.wide .tag-row {
    padding-inline: 5px;
  }
  .wide .start-label,
  .wide .tag-row :deep(.q-tab__content) {
    padding-inline: 5px;
  }
}

/* 拖拽相关样式 */
.draggable-container {
  width: 100%;
}

.draggable-tag {
  cursor: move;
  touch-action: none;
}

.ghost {
  opacity: 0.15;
}

.fixed-tag {
  cursor: pointer;
}
</style>
