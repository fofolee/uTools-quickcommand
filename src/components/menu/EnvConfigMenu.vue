<template>
  <SettingsPanel title="环境配置" icon="terminal">
    <h3>脚本运行环境</h3>
    <p>
      仅本机生效，适用于 quickcommand 和 HTML 以外的脚本。PATH 会覆盖原有路径。
    </p>
    <q-input
      v-model="$root.nativeProfile.envPath"
      outlined
      dense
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
      autogrow
      label="Alias · 每行一条"
      placeholder="alias python=/usr/bin/python3"
      @blur="$root.saveProfile"
    />
    <q-separator class="q-my-lg" />
    <UserData embedded />
  </SettingsPanel>
</template>
<script setup>
import SettingsPanel from "./SettingsPanel.vue";
import UserData from "components/popup/UserData.vue";
</script>
