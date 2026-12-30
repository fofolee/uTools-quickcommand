<template>
  <SettingsPanel compact title="环境配置" icon="qc_environment">
    <div class="row items-center">
      <h3>脚本运行环境</h3>
      <span class="local">仅本机</span>
    </div>
    <p>除 quickcommand 和 HTML 外的脚本均适用。设置 PATH 会覆盖原有路径。</p>
    <q-input
      v-model="$root.nativeProfile.envPath"
      outlined
      dense
      input-style="font-family: monospace"
      autogrow
      label="环境变量 PATH"
      placeholder="/usr/local/bin:/usr/bin:/bin"
      @update:model-value="invalidate"
      @blur="$root.saveProfile"
    />
    <q-input
      v-if="$q.platform.is.mac || $q.platform.is.linux"
      v-model="$root.nativeProfile.alias"
      class="q-mt-sm"
      outlined
      dense
      input-style="font-family: monospace"
      autogrow
      label="Alias · 每行一条"
      placeholder="alias python=python3"
      @update:model-value="invalidate"
      @blur="$root.saveProfile"
    />
    <div class="probe">
      <q-btn
        flat
        dense
        no-caps
        color="primary"
        icon="play_arrow"
        :loading="checking"
        label="测试 Python"
        @click="checkPython($root.nativeProfile)"
      >
        <q-tooltip
          >用当前 PATH 和 Alias 执行 Python，显示版本和实际路径</q-tooltip
        >
      </q-btn>
      <output v-if="result" :class="{ 'text-negative': failed }">{{
        result
      }}</output>
      <span v-else>查看脚本实际使用的版本和路径</span>
    </div>
    <q-separator class="separator" />
    <UserData embedded />
  </SettingsPanel>
</template>
<script setup>
import SettingsPanel from "./SettingsPanel.vue";
import UserData from "components/popup/UserData.vue";
import { ref } from "vue";
import programs from "js/options/programs";
import { scriptEnvironment } from "../../../plugin/lib/run/environment";

const checking = ref(false);
const result = ref("");
const failed = ref(false);
let revision = 0;
function invalidate() {
  revision++;
  result.value = "";
}
function checkPython(profile) {
  const current = ++revision;
  checking.value = true;
  const finish = (text, error) => {
    checking.value = false;
    if (revision !== current) return;
    failed.value = !!error;
    result.value = String(error || text || "没有输出").trim();
  };
  try {
    window.runCodeFile(
      'import sys\nprint("Python " + sys.version.split()[0])\nprint(sys.executable)',
      { ...programs.python, ...scriptEnvironment(profile) },
      false,
      finish,
      false
    );
  } catch (err) {
    finish(null, err.message);
  }
}
</script>
<style scoped>
.probe {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
  font-size: 12px;
}
.probe .q-btn {
  flex: none;
  padding: 4px 9px;
  background: var(--wash);
  border-radius: 8px;
}
.probe span {
  opacity: 0.65;
}
.probe output {
  white-space: pre-line;
  overflow-wrap: anywhere;
  font-family: monospace;
}
.local {
  margin-left: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  background: var(--wash);
}
.separator {
  margin: 12px -14px 8px;
  background: var(--line);
}
</style>
