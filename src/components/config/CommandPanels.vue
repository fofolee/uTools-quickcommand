<template>
  <q-tab-panels
    class="absolute-right command-panels"
    :data-skin="appearance.preset"
    :data-hidden="appearance.hidden.join(' ')"
    :style="{
      '--columns': cardStyle.columns,
      '--min-card-width': cardStyle.minWidth || '100%',
      '--card-radius': appearance.radius + 'px',
      '--card-padding': cardGap / 2 + 'px',
      bottom: footerBarHeight,
      left: tabBarWidth,
    }"
    v-model="currentTag"
  >
    <q-tab-panel
      style="padding: 0"
      v-for="tag in allQuickCommandTags"
      :key="tag"
      :name="tag"
    >
      <q-scroll-area
        style="height: 100%"
        :thumb-style="{
          background: 'grey',
          width: '6px',
          opacity: 0.5,
        }"
      >
        <draggable
          :model-value="currentTagQuickCommands"
          @update:model-value="handleCommandsReorder"
          :component-data="{
            type: 'div',
            class: 'command-items',
          }"
          item-key="features.code"
          handle=".q-card"
          :disabled="currentTag === '默认' || currentTag === '搜索结果'"
        >
          <template #item="{ element: commandInfo }">
            <div
              :key="commandInfo.features.code"
              class="relative-position q-pa-sm command-item"
            >
              <CommandCard
                :commandInfo="commandInfo"
                v-if="
                  cardStyle.code !== 1 ||
                  runnable.has(commandInfo.features.code)
                "
                :isCommandActivated="enabled.has(commandInfo.features.code)"
                :canRunInConfigurationPage="
                  runnable.has(commandInfo.features.code)
                "
                :cardStyle="cardStyle"
                @commandChanged="$emit('command-changed', $event)"
              ></CommandCard>
            </div>
          </template>
        </draggable>
      </q-scroll-area>
    </q-tab-panel>
  </q-tab-panels>
</template>

<script>
import { canLaunch } from "js/commandDock";
import {
  activeCardAppearance,
  defaultCardAppearance,
} from "js/options/cardAppearance";
import CommandCard from "components/CommandCard.vue";
import draggable from "vuedraggable";
import { useCommandManager } from "js/commandManager.js";
import { dbManager } from "js/utools.js";

export default {
  name: "CommandPanels",
  components: {
    CommandCard,
    draggable,
  },
  data() {
    return {
      commandManager: useCommandManager(),
      revealHidden: false,
      cardStyleSheet: {
        mini: { columns: 5, minWidth: "clamp(158px, 6.6vw, 170px)", code: 1 },
        dense: { columns: 3, minWidth: "265px", code: 2 },
        normal: { columns: 2, minWidth: "344px", code: 3 },
        large: { columns: 1, code: 4 },
      },
    };
  },
  props: {
    footerBarHeight: {
      type: String,
      required: true,
    },
    tabBarWidth: {
      type: String,
      required: true,
    },
  },
  watch: {
    "searchResults.length"(count) {
      this.$emit("search-count", count);
    },
    visibleCount: {
      immediate: true,
      handler(count) {
        this.$emit("count", count);
      },
    },
    currentTag() {
      this.revealHidden = false;
    },
    "$root.profile.commandCardStyle"() {
      this.revealHidden = false;
    },
  },
  computed: {
    appearance() {
      return activeCardAppearance(this.$root);
    },
    cardGap() {
      if (
        this.appearance === defaultCardAppearance &&
        this.$q.screen.width >= 1400
      )
        return 20;
      return this.appearance.gap;
    },
    cardStyle() {
      return this.cardStyleSheet[
        this.revealHidden ? "normal" : this.$root.profile.commandCardStyle
      ];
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
    enabled() {
      return new Set(
        this.commandManager.state.activatedQuickCommandFeatureCodes
      );
    },
    runnable() {
      return new Set(
        this.currentTagQuickCommands
          .filter((cmd) => canLaunch(cmd, this.enabled.has(cmd.features.code)))
          .map((cmd) => cmd.features.code)
      );
    },
    visibleCount() {
      return this.cardStyle.code === 1
        ? this.runnable.size
        : this.currentTagQuickCommands.length;
    },
    commandSearchKeyword() {
      return this.commandManager.state.commandSearchKeyword;
    },
    allQuickCommands() {
      return this.commandManager.state.allQuickCommands;
    },
    searchResults() {
      if (!this.commandSearchKeyword || this.commandSearchKeyword.length < 2)
        return [];
      const results = [];
      for (const command of Object.values(this.allQuickCommands)) {
        const { explain } = command.features;
        const match = window.pinyinMatch.match(
          explain,
          this.commandSearchKeyword
        );
        if (!match) continue;
        const copy = window.lodashM.cloneDeep(command);
        const word = explain.slice(match[0], match[1] + 1);
        copy.features.explain = explain.replace(
          word,
          `<strong style="color:#ed6237">${word}</strong>`
        );
        results.push(copy);
      }
      return results;
    },
    // 当前标签下的所有快捷命令
    currentTagQuickCommands() {
      if (this.currentTag === "搜索结果") return this.searchResults;
      const commands = Object.values(
        window.lodashM.cloneDeep(this.allQuickCommands)
      );

      // 根据 order 排序
      const sortByOrder = (cmds) => {
        return cmds.sort((a, b) => {
          const orderA = a.order ?? Number.MAX_SAFE_INTEGER;
          const orderB = b.order ?? Number.MAX_SAFE_INTEGER;
          return orderA - orderB;
        });
      };

      switch (this.currentTag) {
        case "未分类":
          return sortByOrder(
            commands.filter((cmd) => !cmd.tags || cmd.tags.length === 0)
          );
        case "默认":
          return commands.filter((cmd) => cmd.tags?.includes(this.currentTag));
        default:
          return sortByOrder(
            commands.filter((cmd) => cmd.tags?.includes(this.currentTag))
          );
      }
    },
  },
  methods: {
    async locate({ tags, features }) {
      const found = await this.commandManager.locateToCommand(
        tags,
        features.code
      );
      // 面板视图隐藏不可运行的命令，临时显示完整列表，不改用户偏好。
      if (!found && this.$root.profile.commandCardStyle === "mini") {
        this.revealHidden = true;
        await this.commandManager.locateToCommand(tags, features.code);
      }
    },
    handleCommandsReorder(commands) {
      // 更新当前tag下的命令顺序
      const tagCommands = {};
      commands.forEach((command, index) => {
        tagCommands[command.features.code] = {
          ...command,
          order: index, // 添加排序信息
        };
      });

      // 更新存储
      this.commandManager.state.allQuickCommands = {
        ...this.allQuickCommands,
        ...tagCommands,
      };

      // 只保存被修改的命令
      this.saveCurrentTagOrderedCommand(tagCommands);
    },
    saveCurrentTagOrderedCommand(tagCommands) {
      // 只保存被修改的命令
      Object.entries(tagCommands).forEach(([code, command]) => {
        if (!this.commandManager.isDefaultCommand(code)) {
          dbManager.putDB(window.lodashM.cloneDeep(command), "qc_" + code);
        }
      });
    },
  },
  emits: ["command-changed", "count", "search-count"],
};
</script>

<style src="../card/appearance.css"></style>
<style scoped>
.command-items {
  display: grid;
  /* 视图列数作为下限，按滚动区实际宽度补列，少量命令也保持相同卡片宽度。 */
  grid-template-columns: repeat(
    auto-fill,
    minmax(min(calc(100% / var(--columns)), var(--min-card-width)), 1fr)
  );
  padding-inline: 4px;
}

.command-item {
  padding: var(--card-padding);
  min-width: 0;
}
/* 面板视图保留原始拖拽索引，隐藏的命令不占网格位置。 */
.command-item:empty {
  display: none;
}
@media (min-width: 1000px) {
  .command-items {
    padding: 6px 10px;
  }
}
</style>
