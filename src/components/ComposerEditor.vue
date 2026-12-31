<template>
  <CommandComposer
    ref="composer"
    standalone
    :key="canvasKey"
    @action="handleComposerAction"
    v-model="commandManager.state.currentCommand"
    :disabled-control-buttons="disabledControlButtons"
    class="fixed-full"
  >
    <template v-if="!isRunComposerPage" #header="{ running }">
      <CommandConfig :running="running"
        v-model="commandManager.state.currentCommand"
        @action="
          ['run', 'save'].includes($event)
            ? $refs.composer.send($event)
            : handleComposerAction($event, commandManager.state.currentCommand)
        "
      />
    </template>
  </CommandComposer>
  <!-- 运行结果 -->
  <CommandRunResult ref="result"></CommandRunResult>
</template>

<script>
import CommandConfig from "components/editor/CommandConfig.vue";
import CommandComposer from "components/composer/CommandComposer.vue";
import CommandRunResult from "components/CommandRunResult";
import { useCommandManager } from "js/commandManager.js";

export default {
  components: { CommandConfig, CommandComposer, CommandRunResult },
  setup() {
    const commandManager = useCommandManager();

    const defaultCommand = commandManager.getDefaultCommand("quickcomposer");

    commandManager.state.currentCommand = {
      ...defaultCommand,
      ...commandManager.getFullComposerCommand(
        commandManager.state.currentCommand
      ),
    };

    return {
      commandManager,
    };
  },
  data: () => ({ canvasKey: 0 }),
  emits: ["editorEvent"],
  computed: {
    isRunComposerPage() {
      return this.$route.name === "composer";
    },
    disabledControlButtons() {
      return this.isRunComposerPage
        ? ["close", "save", "apply"]
        : ["close", "save", "apply", "run"];
    },
  },
  methods: {
    handleComposerAction(actionType, command) {
      switch (actionType) {
        case "new":
          this.commandManager.state.currentCommand =
            this.commandManager.getDefaultCommand("quickcomposer");
          this.canvasKey++;
          return;
        case "run":
          return this.runCurrentCommand(command);
        case "back":
        case "close":
          return this.$emit("editorEvent", "back");
        case "save": {
          const data = this.commandManager.getLitedComposerCommand(command);
          this.$emit("editorEvent", "save", data);
          // 保存成功后沿用正式命令 ID，使本次绘制对话随命令迁移。
          if (data.features.code)
            this.commandManager.state.currentCommand.features.code =
              data.features.code;
          return;
        }
      }
    },
    runCurrentCommand(command) {
      this.$refs.result.runCurrentCommand(command);
    },
  },
};
</script>
