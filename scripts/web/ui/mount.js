import { iconMapFn } from "js/icons";
import { createApp, h, ref } from "vue";
import { routeLocationKey } from "vue-router";
import * as quasar from "quasar";
const { Quasar, ClosePopup, Ripple, Notify, Dialog } = quasar;
const components = Object.fromEntries(
  Object.entries(quasar).filter(([name]) => /^Q[A-Z]/.test(name))
);
const directives = { ClosePopup, Ripple };
import "quasar/dist/quasar.css";
import "css/composer.css";
import "@quasar/extras/material-icons/material-icons.css";
import QuickCommand from "components/quickcommandUI/QuickCommand.vue";
import Editor from "components/composer/CommandComposer.vue";
import { editorRun } from "js/composer/core/trace";
import { compile } from "js/composer/core/compile";
import { useCommandManager } from "js/commandManager";
const app = createApp({
  setup() {
    const manager = useCommandManager();
    manager.getAllQuickCommands();
    const draft = manager.getDefaultCommand("quickcomposer");
    Object.assign(draft.features, {
      code: "key_webdebug",
      explain: "Web 画布调试",
    });
    const command = ref(
      manager.state.allQuickCommands[draft.features.code] || draft
    );
    const status = ref("");
    let current;
    async function action(type, data) {
      let run;
      try {
        if (type === "save") {
          const code = manager.saveCommand(
            manager.getLitedComposerCommand(data),
            { showMessage: false }
          );
          if (!code) throw Error("保存失败");
          if (window.qcWeb.scratch) await window.qcWeb.flush();
          status.value = window.qcWeb.scratch
            ? "已保存到插件临时存储"
            : "已保存到此浏览器";
        } else if (type === "run") {
          const lines = [];
          status.value = "运行中";
          const source = data[editorRun]?.code || compile(data.flows);
          run = current = window.qcRunManager.startRun({
            name: "画布调试",
            program: "quickcomposer",
            autoFinishOnIdle: true,
          });
          const vars = data[editorRun]?.start(null, run) || {};
          run.signal.addEventListener(
            "abort",
            () => {
              if (current === run) status.value = "已停止";
            },
            { once: true }
          );
          await window.evalCodeInSandbox(
            source,
            {
              ...vars,
              console: { log: (...values) => lines.push(...values) },
            },
            { runContext: run }
          );
          if (current === run && !run.isAborted)
            status.value = JSON.stringify(lines);
        }
      } catch (e) {
        if (!run || (current === run && !run.isAborted))
          status.value = e.message || String(e);
      } finally {
        if (type === "run") data[editorRun]?.finish?.();
      }
    }
    return {
      command,
      status,
      action,
      accentColor: "#007e88",
      activeTheme: null,
      useHostAcrylic: false,
    };
  },
  render() {
    const editor = h(
      Editor,
      {
        class: "fixed-full",
        modelValue: this.command,
        "onUpdate:modelValue": (v) => (this.command = v),
        onAction: this.action,
        disabledControlButtons: ["apply", "close"],
      },
      {
        header: () =>
          h(
            "div",
            { class: "row items-center q-px-md q-py-xs bg-grey-2 text-dark" },
            [
              h(
                "strong",
                window.qcWeb.host
                  ? "uTools " +
                      window.qcWeb.host.version +
                      " · " +
                      window.qcWeb.host.windowType
                  : "离线 · 未连接插件"
              ),
              h(
                "span",
                { class: "q-mx-md" },
                "Web 调试 · 仅运行可信脚本 · " +
                  (window.qcWeb.scratch ? "插件临时存储" : "仅保存到本机浏览器")
              ),
              h(
                "output",
                { class: "col ellipsis", title: this.status },
                this.status
              ),
            ]
          ),
      }
    );
    return [editor, h(QuickCommand)];
  },
});
app.use(Quasar, {
  config: { iconMapFn },
  components,
  directives,
  plugins: { Notify, Dialog },
});
app.provide(routeLocationKey, { name: "web" });
app.mount("#q-app");
