<template>
  <div>
    <HtmlResult
      v-if="showFrame"
      :html="runResult.join('')"
      :initial-height="frameInitHeight"
      :run-id="runId"
      @resize="$emit('frameLoad', $event)"
    />
    <div
      v-else
      v-show="!!runResult.length"
      :class="{ 'text-red': !runResultStatus }"
      class="text q-px-md q-py-sm"
    >
      <div v-for="item in runResult" :key="item">
        <ObjectTree :obj="item" v-if="typeof item === 'object'" />
        <pre
          class="result undefined"
          v-else-if="typeof item === 'undefined'"
          v-text="'undefined'"
        />
        <pre
          class="result"
          :class="{ wrapLine: !isTable }"
          v-text="item"
          v-else
        />
      </div>
    </div>
  </div>
</template>

<script>
import ObjectTree from "components/popup/ObjectTree";
import HtmlResult from "./HtmlResult.vue";

export default {
  components: { ObjectTree, HtmlResult },
  emits: ["frameLoad"],
  props: {
    enableHtml: Boolean,
    runResultStatus: Boolean,
    runResult: Array,
    frameInitHeight: Number,
    runId: String,
  },
  computed: {
    showFrame() {
      return this.enableHtml && this.runResultStatus;
    },
    // 判断是否是转为表格的结果，表格结果不需要换行，第二行一般包含分隔符---
    isTable() {
      const result = this.runResult?.[0];
      if (typeof result !== "string") return false;
      return result.split("\n")?.[1]?.includes("---");
    },
  },
};
</script>

<style scoped>
.text {
  font-family: Consolas, Monaco, "Courier New";
}

.result {
  word-wrap: break-word;
  max-width: 100%;
  margin: 0;
}

.result.wrapLine {
  white-space: pre-wrap;
}

.undefined {
  color: #999;
  font-style: italic;
}
</style>
