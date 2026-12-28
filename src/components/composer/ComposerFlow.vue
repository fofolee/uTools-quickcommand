<template>
  <div class="composer-flow">
    <FlowCanvas
      ref="canvas"
      :commands="commands"
      :selected="selected"
      @select="selected = $event"
      @insert="insert"
      @change="commands = $event"
    />
    <aside v-show="current">
      <div class="row items-center q-mb-sm">
        <b>步骤 {{ index + 1 }} · 节点配置</b><q-space />
        <q-btn
          flat
          dense
          label="移到开头"
          v-if="index > 0 && !current?.chainId"
          @click="moveFirst"
        />
        <q-btn flat dense icon="close" @click="selected = null" />
      </div>
      <div
        v-for="(cmd, i) in commands"
        :key="cmd.id"
        v-show="cmd.id === selected"
      >
        <ComposerCard
          v-model="commands[i]"
          :command-index="i"
          @remove="removeCommand(i)"
          @run="$emit('action', 'run', $event)"
          @add-branch="addBranch"
          @toggle-collapse="handleChainCollapse"
          @add-command="handleAddCommand($event, i)"
          @toggle-chain-disable="handleToggleChainDisable"
        />
      </div>
      <div class="text-caption q-mt-md text-grey">
        点击左侧操作可在此步骤后插入节点
      </div>
    </aside>
  </div>
</template>
<script>
import FlowCanvas from "./canvas/FlowCanvas.vue";
import { connect } from "js/composer/graph";
import ComposerCard from "./ComposerCard.vue";
import { findCommandByValue } from "js/composer/composerConfig";
import { getUniqueId } from "js/common/uuid";
export default {
  components: { FlowCanvas, ComposerCard },
  props: {
    modelValue: { type: Array, required: true },
    showCloseButton: Boolean,
  },
  emits: ["update:modelValue", "action"],
  data() {
    return { selected: null };
  },
  computed: {
    index() {
      return this.commands.findIndex((c) => c.id === this.selected);
    },
    current() {
      return this.commands[this.index];
    },
    commands: {
      get() {
        return this.modelValue;
      },
      set(value) {
        this.$emit("update:modelValue", value);
      },
    },
  },
  methods: {
    moveFirst() {
      this.commands = connect(this.commands, -1, this.index);
      this.$nextTick(() => this.$refs.canvas.layout());
    },
    insert(action, point) {
      const command = window.lodashM.cloneDeep(
        findCommandByValue(action.value)
      );
      if (!command) return;
      const items = command.commandChain || [null],
        chainId = getUniqueId();
      const added = items.map((commandType, i) => ({
        ...command,
        id: getUniqueId(),
        ...(commandType ? { commandType, chainId } : {}),
        ...(point ? { position: { x: point.x + i * 266, y: point.y } } : {}),
      }));
      let index = this.index < 0 ? this.commands.length : this.index + 1;
      if (this.current?.chainId && this.current.isCollapsed)
        index = this.getChainIndex(this.current.chainId).endIndex + 1;
      const next = this.commands.slice();
      next.splice(index, 0, ...added);
      this.commands = next;
      this.selected = added[0].id;
      if (!point) this.$nextTick(() => this.$refs.canvas.fit());
    },
    isFirstCommandInChain(command) {
      if (!command.commandChain) return false;
      return command.commandType === command.commandChain?.[0];
    },
    removeRangeCommand(startIndex, endIndex, chainId) {
      if (!endIndex) endIndex = startIndex;
      const newCommands = [...this.commands];
      // 从后往前删除，避免索引变化
      for (let i = endIndex; i >= startIndex; i--) {
        const cmd = newCommands[i];
        // 如果chainId不为空，则只删除指定chainId的命令
        if (chainId && cmd.chainId !== chainId) continue;
        newCommands.splice(i, 1);
      }
      this.$emit("update:modelValue", newCommands);
    },
    removeCommand(index) {
      const command = this.commands[index];

      // 如果是链式命令的起始命令
      if (this.isFirstCommandInChain(command)) {
        // 显示确认对话框
        quickcommand
          .showButtonBox(["全部删除", "保留内部命令", "手抖👋"])
          .then(({ id }) => {
            if (id !== 0 && id !== 1) return;
            const chainId = command.chainId;
            const { startIndex, endIndex } = this.getChainIndex(chainId);
            this.removeRangeCommand(
              startIndex,
              endIndex,
              id === 0 ? null : chainId
            );
          });
      } else {
        // 如果不是链式命令的起始命令，直接删除
        this.removeRangeCommand(index);
      }
    },
    // 查找不可重复出现的分支
    findUniqueBranch(chainId, commandType) {
      const uniqueBranch = ["default", "catch", "finally", "else"];
      if (!uniqueBranch.includes(commandType)) return false;
      return !!this.commands.find(
        (cmd) => cmd.chainId === chainId && cmd.commandType === commandType
      );
    },
    // 链式命令添加分支命令
    addBranch({ chainId, commandType, value }) {
      if (this.findUniqueBranch(chainId, commandType))
        return quickcommand.showMessageBox("该分支仅允许存在一个", "warning");
      const newCommands = [...this.commands];
      const branchCommand = {
        ...window.lodashM.cloneDeep(findCommandByValue(value)),
        id: getUniqueId(),
        chainId: chainId,
        commandType: commandType,
      };

      // 找到对应的 chainId 的最后一个命令位置
      const { endIndex } = this.getChainIndex(chainId);

      // 在最后一个命令之前插入新的分支命令
      if (endIndex !== -1) {
        const terminal = newCommands.findIndex(
          (c) =>
            c.chainId === chainId &&
            ((commandType === "else if" && c.commandType === "else") ||
              (commandType === "catch" && c.commandType === "finally") ||
              (commandType === "case" && c.commandType === "default"))
        );
        newCommands.splice(
          terminal < 0 ? endIndex : terminal,
          0,
          branchCommand
        );
        this.$emit("update:modelValue", newCommands);
      }
    },
    getChainIndex(chainId, commands = this.commands) {
      const startIndex = commands.findIndex((cmd) => cmd.chainId === chainId);
      const endIndex = commands.findLastIndex((cmd) => cmd.chainId === chainId);
      return { startIndex, endIndex };
    },
    copyCommands(commands) {
      // 生成新的chainId
      const ids = new Map();
      // 复制并修改每个命令
      const newCommands = [];
      commands.forEach((cmd) => {
        const copiedCommand = window.lodashM.cloneDeep(cmd);
        copiedCommand.id = getUniqueId();
        delete copiedCommand.position;
        if (cmd.chainId) {
          if (!ids.has(cmd.chainId)) ids.set(cmd.chainId, getUniqueId());
          copiedCommand.chainId = ids.get(cmd.chainId);
        }
        newCommands.push(copiedCommand);
      });
      return newCommands;
    },
    handleAddCommand(event, index) {
      const { command, type } = event;
      if (type === "function") {
        // 如果是创建新函数的事件，传递给FlowTabs处理
        this.$emit("action", "addFlow", command);
      } else {
        // 原有的复制命令逻辑保持不变
        if (type === "chain") {
          // 如果是复制链式命令
          const { startIndex, endIndex } = this.getChainIndex(command.chainId);
          const chainCommands = this.commands.slice(startIndex, endIndex + 1);
          const newChainCommands = this.copyCommands(chainCommands);
          const newCommands = [...this.commands];
          newCommands.splice(endIndex + 1, 0, ...newChainCommands);
          this.$emit("update:modelValue", newCommands);
        } else {
          // 单个命令的复制逻辑
          const newCommand = {
            ...window.lodashM.cloneDeep(command),
            position: undefined,
            id: getUniqueId(),
          };
          const newCommands = [...this.commands];
          newCommands.splice(index + 1, 0, newCommand);
          this.$emit("update:modelValue", newCommands);
        }
      }
    },
    handleToggleChainDisable({ chainId, disabled }) {
      // 禁用时折叠链式命令
      if (disabled) {
        this.handleChainCollapse({ chainId, isCollapsed: false });
      }

      const { startIndex, endIndex } = this.getChainIndex(chainId);
      const newCommands = [...this.commands];
      newCommands.forEach((cmd, idx) => {
        if (idx >= startIndex && idx <= endIndex) {
          cmd.disabled = disabled;
        }
      });
      this.$emit("update:modelValue", newCommands);
    },
    collapseAll() {
      // 遍历所有命令，设置折叠状态
      const newCommands = this.commands.map((cmd) => ({
        ...cmd,
        isCollapsed: true,
      }));
      this.$emit("update:modelValue", newCommands);
    },
    expandAll() {
      // 遍历所有命令，展开状态
      const newCommands = this.commands.map((cmd) => ({
        ...cmd,
        isCollapsed: false,
      }));
      this.$emit("update:modelValue", newCommands);
    },
    // 链式命令折叠
    handleChainCollapse(event) {
      const chainId = event.chainId;
      const isCollapsed = !event.isCollapsed; // 取反，因为我们要切换状态
      if (!chainId) return;

      // 遍历commands找到相同chainId的第一个命令的index
      const { startIndex } = this.getChainIndex(chainId);
      if (startIndex === -1) return;

      // 更新命令的折叠状态
      const newCommands = [...this.commands];
      newCommands[startIndex] = {
        ...newCommands[startIndex],
        isCollapsed,
      };

      this.$emit("update:modelValue", newCommands);
    },
  },
};
</script>
<style scoped>
aside {
  position: absolute;
  top: 14px;
  right: 14px;
  bottom: 74px;
  width: min(510px, 54%);
  border-radius: 14px;
  background: white;
  padding: 16px;
  overflow: auto;
  box-shadow: 0 8px 32px #14264724;
}
.body--dark aside {
  background: #252932;
}
</style>
