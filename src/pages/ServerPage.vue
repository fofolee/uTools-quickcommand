<template>
  <main class="server-page">
    <BackgroundLayer />
    <header>
      <div class="methods">
        <q-badge color="primary">GET</q-badge>
        <q-badge color="primary">POST</q-badge>
        <q-tooltip>请求参数可直接用作脚本变量</q-tooltip>
      </div>
      <div class="address">
        <span>http://127.0.0.1:</span>
        <input
          v-model="$root.nativeProfile.serverPort"
          aria-label="服务端口"
          title="修改端口"
          inputmode="numeric"
          @keydown.enter="$event.target.blur()"
          @blur="restartServer"
        />
      </div>
      <span class="hint">请求参数可直接用作脚本变量</span>
      <q-space />
      <span class="status" :class="{ running }">
        {{ running ? "运行中" : "已停止" }}
      </span>
      <q-btn
        flat
        round
        dense
        icon="help_outline"
        aria-label="服务帮助"
        @click="showHelp"
      >
        <q-tooltip>服务帮助</q-tooltip>
      </q-btn>
      <q-btn
        v-if="saveCodeTimer"
        flat
        color="primary"
        icon="restart_alt"
        aria-label="正在保存"
        label="正在保存"
        @click="saveCode"
      />
      <q-btn
        v-else
        unelevated
        :color="running ? 'negative' : 'primary'"
        :icon="running ? 'stop' : 'play_arrow'"
        :aria-label="running ? '停止服务' : '开启服务'"
        :label="running ? '停止服务' : '开启服务'"
        @click="running ? stopServer() : enableServer()"
      />
    </header>
    <CodeEditor
      v-model="cmd"
      class="server-editor"
      language="quickcommand"
      placeholder="在这里编写处理请求的脚本"
      @update:modelValue="saveCode"
    />
  </main>
</template>

<script>
import BackgroundLayer from "components/config/BackgroundLayer.vue";
import CodeEditor from "components/editor/CodeEditor.vue";
import { dbManager } from "js/utools.js";
import { ref } from "vue";

export default {
  components: { BackgroundLayer, CodeEditor },
  computed: {
    running() {
      return this.$root.nativeProfile.serverStatus;
    },
  },
  setup() {
    const cmd = ref(dbManager.getStorage("cfg_serverCode") || "");
    const saveCodeTimer = ref(null);
    return { cmd, saveCodeTimer };
  },
  methods: {
    enableServer() {
      if (!this.cmd)
        return quickcommand.showMessageBox("脚本不能为空！", "warning");
      quickcommand
        .showConfirmBox(
          "请注意，该接口未做任何权限鉴定，千万不要试图将本端口转发出去，否则无异于将本机的 shell 权限暴露在公网！",
          "FBI WARNING"
        )
        .then(() => {
          this.$root.nativeProfile.serverStatus = true;
          window
            .quickcommandHttpServer()
            .run(this.$root.nativeProfile.serverPort);
          quickcommand.showMessageBox("启动服务成功！");
        });
    },
    stopServer() {
      window.quickcommandHttpServer().stop();
      this.$root.nativeProfile.serverStatus = false;
      quickcommand.showMessageBox("关闭服务成功！");
    },
    restartServer() {
      if (!this.$root.nativeProfile.serverPort)
        this.$root.nativeProfile.serverPort = 33442;
      if (this.$root.nativeProfile.serverStatus) {
        window.quickcommandHttpServer().stop();
        window
          .quickcommandHttpServer()
          .run(this.$root.nativeProfile.serverPort);
        quickcommand.showMessageBox("服务已重启");
      }
    },
    saveCode() {
      clearTimeout(this.saveCodeTimer);
      this.saveCodeTimer = setTimeout(() => {
        dbManager.setStorage("cfg_serverCode", this.cmd);
        this.saveCodeTimer = null;
      }, 1000);
    },
    showHelp() {
      window.showUb.help("#GNjEg");
    },
  },
};
</script>

<style scoped>
.server-page {
  --line: color-mix(in srgb, currentColor 11%, transparent);
  --surface: color-mix(in srgb, white 88%, transparent);
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  padding: 6px 10px 10px;
  gap: 6px;
  color: var(--utools-font-color);
}
.body--dark .server-page {
  --surface: rgba(30, 30, 30, 0.88);
}
header,
.address,
.status {
  display: flex;
  align-items: center;
}
header {
  position: relative;
  gap: 8px;
  padding: 0 4px;
  white-space: nowrap;
}
.methods {
  display: flex;
  gap: 4px;
}
.methods .q-badge {
  padding: 4px 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
}
.hint {
  font-size: 12px;
  opacity: 0.8;
}
.status {
  gap: 5px;
  font-size: 12px;
  color: color-mix(in srgb, currentColor 70%, transparent);
}
.status::before {
  content: "";
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}
.running::before {
  background: var(--q-positive);
}
header .q-btn:last-child {
  border-radius: 9px;
  min-height: 32px;
  padding: 4px 12px;
}
@media (max-width: 740px) {
  header {
    gap: 4px;
    padding: 0;
  }
  .status {
    display: none;
  }
}
@media (max-width: 650px) {
  header .q-btn:last-child {
    padding: 4px 6px;
  }
  header :deep(.q-btn__content .block) {
    display: none !important;
  }
  header :deep(.q-icon) {
    margin: 0;
  }
}
@media (max-width: 575px) {
  .hint {
    display: none;
  }
}
@media (max-width: 410px) {
  .methods .q-badge {
    padding-inline: 4px;
  }
  header .address {
    font-size: 11px;
  }
}
.server-page .server-editor {
  flex: 1;
  min-height: 0;
  border-radius: 16px;
  border: 1px solid var(--line);
  background: var(--card-glass, var(--surface));
  backdrop-filter: blur(16px);
  box-shadow: 0 5px 20px #16253708;
}
.themed ~ .server-editor {
  background: var(
    --card-glass,
    color-mix(in srgb, var(--surface) 72%, transparent)
  );
}
.address {
  font: 13px monospace;
  gap: 3px;
}
.address input {
  width: 7ch;
  border: 1px solid var(--line);
  border-radius: 7px;
  padding: 5px;
  color: inherit;
  background: var(--surface);
  text-align: center;
}
.address input:focus {
  outline: 2px solid var(--q-primary);
}
.server-editor :deep(.editor-container) {
  margin-top: 8px;
}
.panel-glass .server-editor :deep(.editor-container) {
  background: color-mix(in srgb, var(--surface) 38%, transparent);
}
.server-editor :deep(.monaco-editor),
.server-editor :deep(.monaco-editor-background),
.server-editor :deep(.monaco-editor .margin) {
  background-color: transparent !important;
}
</style>
