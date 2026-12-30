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
      placeholder="alias python=/usr/bin/python3"
      @blur="$root.saveProfile"
    />
    <q-separator class="separator" />
    <UserData embedded />
  </SettingsPanel>
</template>
<script setup>
import SettingsPanel from "./SettingsPanel.vue";
import UserData from "components/popup/UserData.vue";
</script>
<style scoped>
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
