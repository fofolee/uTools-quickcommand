<template>
  <q-scroll-area
    v-bind="$attrs"
    v-show="$root.profile.commandCardStyle !== 'mini'"
    class="absolute-left tag-bar"
    :thumb-style="{
      width: '2px',
    }"
    :style="{
      width: tabBarWidth,
      zIndex: 1,
    }"
  >
    <q-tabs
      :model-value="startOpen ? null : currentTag"
      @update:model-value="
        currentTag = $event;
        $emit('browse');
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
            class="draggable-tag"
          >
            {{ element }}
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
        class="fixed-tag"
      >
        {{ tag }}
        <q-tooltip v-if="tag === '未分类'">
          所有没有添加标签的命令都会归在未分类 <br />
          可以在新建命令时在标签一栏选择或直接键入标签名来添加标签
        </q-tooltip>
      </q-tab>
    </q-tabs>
  </q-scroll-area>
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
  inheritAttrs: false,
  components: {
    draggable,
  },
  emits: ["browse"],
  props: {
    startOpen: Boolean,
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

.q-scroll-area {
  height: 100vh;
}

/* 标签栏和底栏内的按钮悬浮效果 */
.q-tabs .q-tab:hover {
  background: rgba(255, 255, 255, 0.1) !important;
}

.body--dark .q-tabs .q-tab:hover {
  background: rgba(255, 255, 255, 0.05) !important;
}

.q-tab {
  word-break: break-all;
  white-space: normal;
  position: relative;
  color: var(--q-blue-grey) !important;
  opacity: 0.7;
  transition: none;
}

/* 激活标签样式 */
.q-tab--active {
  color: var(--q-primary) !important;
  font-weight: 600 !important;
  opacity: 1;
}

.q-tab:hover::after {
  content: "";
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  background: var(--q-primary);
  opacity: 0.1;
  border-radius: 4px;
  transition: opacity 0.3s;
}

/* 特殊标签样式（搜索结果和激活面板） */
.q-tab[data-search-result="true"],
.q-tab[data-active-panel="true"] {
  color: #4286de !important;
  font-weight: 600 !important;
}

/* 标签悬浮效果 */
.q-tab:hover {
  opacity: 0.9;
}

.tag-bar :deep(.q-tab__indicator) {
  transition: none !important;
}

/* 标签栏过渡动画 */
.tag-bar {
  transition: all 0.35s cubic-bezier(0.4, 0, 0.2, 1);
  will-change: width, opacity;
  opacity: 1;
  background: transparent;
}

/* 标签栏隐藏时的样式 */
.tag-bar[style*="display: none"] {
  opacity: 0;
  width: 0 !important;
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
  cursor: default;
}
</style>
