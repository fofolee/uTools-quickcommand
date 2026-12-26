<template>
  <div class="json-rules">
    <p :class="{ 'text-negative': error }" role="status">{{ hint }}</p>
    <div class="panes">
      <label>
        编辑规则
        <textarea
          :value="draft"
          :aria-invalid="!!error"
          spellcheck="false"
          @input="edit($event.target.value)"
        />
      </label>
      <label>
        实际注册预览
        <span><q-icon name="lock" /> 只读</span>
        <textarea
          readonly
          :value="preview"
          :placeholder="error ? '请先修正左侧规则' : '请先填写命令名称'"
        />
      </label>
    </div>
  </div>
</template>

<script>
import commandTypes from "js/options/commandTypes";
import { resolveTriggers } from "js/commandRules";

export default {
  props: { features: { type: Object, required: true } },
  emits: ["update"],
  data() {
    return { draft: JSON.stringify(this.features.cmds, null, 2), error: "" };
  },
  computed: {
    triggers() {
      return resolveTriggers(this.features);
    },
    preview() {
      if (this.error || !this.features.explain) return "";
      return JSON.stringify(this.triggers.cmds, null, 2);
    },
    hint() {
      if (this.error) return this.error + "，本次输入未应用。";
      if (!this.triggers.triggerByName)
        return "仅按自定义规则触发。输入 [] 可恢复按名称触发。";
      return this.features.explain
        ? `当前按命令名称「${this.features.explain}」触发，改名后自动更新。`
        : "当前按名称触发，填写命令名称后即可预览。";
    },
  },
  methods: {
    edit(value) {
      this.draft = value;
      let rules;
      try {
        rules = JSON.parse(value);
      } catch {
        this.error = "JSON 格式有误";
        return;
      }
      if (!Array.isArray(rules)) {
        this.error = "规则必须是 JSON 数组";
        return;
      }
      const invalid = rules.findIndex((rule) => {
        if (typeof rule === "string") return false;
        if (!Object.hasOwn(commandTypes, rule?.type) || rule.type === "key")
          return true;
        return rule.type === "window" && !Array.isArray(rule.match?.app);
      });
      if (invalid !== -1) {
        this.error = `第 ${invalid + 1} 条规则无效`;
        return;
      }
      this.error = "";
      this.$emit("update", rules);
    },
  },
};
</script>

<style scoped>
.json-rules p {
  margin: 5px 0 14px;
  font-size: 13px;
  opacity: 0.8;
  overflow-wrap: anywhere;
}
.panes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
  gap: 14px;
}
label {
  font-size: 13px;
  font-weight: 500;
}
span {
  float: right;
  opacity: 0.65;
  font-size: 12px;
}
textarea {
  display: block;
  margin-top: 7px;
  padding: 10px 12px;
  width: 100%;
  height: 178px;
  resize: vertical;
  border-radius: 8px;
  border: 1px solid rgba(128, 128, 128, 0.35);
  background: transparent;
  color: inherit;
  font: 13px/1.6 Consolas, Monaco, monospace;
}
textarea:read-only {
  background: var(--transparent-bg-color);
}
textarea:focus {
  outline: 1px solid var(--q-primary);
}
textarea[aria-invalid="true"] {
  outline: 1px solid var(--q-negative);
}
</style>
