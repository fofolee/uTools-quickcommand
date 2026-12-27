<template>
  <!-- mini 模式下如果命令未启用或者不可直接运行则隐藏卡片面板 -->
  <div
    class="relative-position card-wrapper"
    v-if="canRunInConfigurationPage || cardStyle.code > 1"
    :id="commandInfo.features.code"
  >
    <!-- mini 模式下不显示各类按钮 -->
    <ControlButtons
      @menu="menuOpen = $event"
      ref="controlButtons"
      v-show="cardStyle.code > 1"
      :isActivated="isCommandActivated"
      :isRunButtonVisible="canRunInConfigurationPage"
      :commandInfo="commandInfo"
      @commandChanged="$emit('commandChanged', $event)"
    />
    <CommandCardContent
      :menu-open="menuOpen"
      :commandInfo="commandInfo"
      :isActivated="isCommandActivated"
      :cardStyleCode="cardStyle.code"
      @click="handleCardClick"
    />
  </div>
</template>

<script>
import { supportsPlatform, canLaunch } from "js/commandDock";
import ControlButtons from "components/card/ControlButtons.vue";
import CommandCardContent from "components/card/CommandCardContent.vue";

export default {
  components: {
    ControlButtons,
    CommandCardContent,
  },
  data: () => ({ menuOpen: false }),
  computed: {
    isPlatformSupported() {
      return supportsPlatform(this.commandInfo.features);
    },
    canRunInConfigurationPage() {
      return canLaunch(this.commandInfo.features, this.isCommandActivated);
    },
  },
  props: {
    commandInfo: Object,
    isCommandActivated: Boolean,
    cardStyle: Object,
  },
  methods: {
    // 命令卡片点击事件
    handleCardClick() {
      // mini视图模式直接运行命令
      if (this.cardStyle.code === 1) {
        return this.$refs.controlButtons.runCommand();
      }
      this.editCommand();
    },
    // 编辑命令
    editCommand() {
      let event = {
        type: "edit",
        data: this.commandInfo.features.code,
      };
      this.$emit("commandChanged", event);
    },
  },
};
</script>
