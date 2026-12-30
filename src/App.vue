<template>
  <router-view v-slot="{ Component }">
    <!-- <transition name="fade"> -->
    <component ref="view" :is="Component" />
    <!-- </transition> -->
  </router-view>
  <QuickCommand />
</template>

<script>
import { iconMapFn } from "./js/icons";
import { defineComponent } from "vue";
import { colors, setCssVar } from "quasar";
import { utoolsFull, dbManager } from "./js/utools.js";
import { autoStartDock } from "./js/commandDock";
import {
  bindDesktopWidgetHooks,
  autoStartWidgets,
  syncDesktopWidgets,
  syncWidgetDarkMode,
} from "./js/commandWidgets";
import { createDockEntry } from "./js/dockEntry";
import { useCommandManager } from "./js/commandManager.js";
import programmings from "./js/options/programs.js";
import { themes } from "./js/options/themes";
import defaultProfile from "./js/options/defaultProfile.js";
import Cron from "croner";
import { createMcpBridge, executeScript } from "./js/mcpBridge";
import { useMembership } from "./js/membership";
import { supportsAcrylic, glassAppearance } from "./js/windowAppearance";
import {
  supportsSchedules,
  listSchedules,
  listenSchedules,
  requestTask,
  removeTask,
} from "./js/schedules";
import QuickCommand from "components/quickcommandUI/QuickCommand";
import { passwordContext } from "js/composer/core/passwords";
import { generateFlowsCode } from "js/composer/runtime";
const { migrateStoredAIConfigs } = require("js/aiConfigUtils.js");

// import autoDetach from "./js/autoDetach.js";

export default defineComponent({
  components: { QuickCommand },
  name: "App",
  beforeCreate() {
    this.$q.iconMapFn = iconMapFn;
  },
  data() {
    return {
      commandManager: useCommandManager(),
      dockWindow: null,
      dockEntry: createDockEntry(utoolsFull),
      setCssVar: setCssVar,
      programs: programmings,
      profile: defaultProfile.common,
      nativeProfile: defaultProfile.native,
      utools: utoolsFull,
      cronJobs: {},
      nativeTasks: {},
      supportsSchedules: supportsSchedules(utoolsFull),
      enterData: {},
      subInputEvent: null,
      membership: useMembership(),
      previewTheme: null,
      previewCard: null,
      acrylic: false,
      firstVisit: false,
    };
  },
  computed: {
    isVIP() {
      return this.membership.active;
    },
    selectedTheme() {
      return (
        this.previewTheme || themes.find((t) => t.id === this.profile.themeId)
      );
    },
    themeOpacity() {
      return this.previewTheme?.opacity ?? this.profile.themeOpacity ?? 100;
    },
    activeTheme() {
      const theme = this.selectedTheme;
      if (!theme || !this.themeOpacity) return null;
      const opacity = this.themeOpacity;
      return { ...theme, opacity, accent: this.accentColor };
    },
    accentColor() {
      const p = this.profile;
      if (!this.selectedTheme) return p.primaryColor;
      return this.mixTheme(
        this.previewTheme?.accent || p.primaryColor,
        p.themeId ? p.previousAccent || p.defaultPrimaryColor : p.primaryColor
      );
    },
    wallpaper() {
      return this.$q.dark.isActive
        ? this.profile.backgroundImgDark
        : this.profile.backgroundImgLight;
    },
    glass() {
      return glassAppearance(
        this.isVIP || !!this.previewTheme,
        this.acrylic,
        this.selectedTheme && !this.themeOpacity && this.profile.themeId
          ? this.profile.previousGlassEffect
          : this.activeTheme && this.previewTheme
          ? this.previewTheme.glassEffect
          : this.profile.glassEffect,
        this.wallpaper,
        this.activeTheme
      );
    },
    useHostAcrylic() {
      return this.glass.acrylic;
    },
  },
  created: function () {
    // 给 preload 里的 MCP 工具用的桥接（运行命令需要界面侧的命令运行器）
    window.qcBridge = createMcpBridge(this);
    const active = new Set();
    window.quickcomposer.invoke = async (id, input = "") => {
      this.commandManager.getAllQuickCommands();
      const command = this.commandManager.state.allQuickCommands[id];
      if (!command) throw Error("找不到命令 " + id);
      if (active.has(id)) throw Error("重复或循环调用 " + id);
      active.add(id);
      try {
        const result = await window.qcBridge.runCommand(
          command,
          String(input),
          60000,
          "composer"
        );
        if (!result.ok) throw Error(result.error);
        return result.output;
      } finally {
        active.delete(id);
      }
    };
    // Agent 改了命令后刷新列表
    window.addEventListener("qc:mcp-changed", () => {
      this.commandManager.getAllQuickCommands();
      this.commandManager.getActivatedFeatures();
      syncDesktopWidgets(this);
    });
    this.init();
  },
  methods: {
    init() {
      window.utools = window.getuToolsLite();
      migrateStoredAIConfigs(dbManager);
      if (!this.checkVer()) return;
      this.firstRun();
      this.startUp();
    },
    checkVer() {
      const requiredVersion = "2.6.1";
      // 有可能版本低到没有这个接口
      let version = utools.getAppVersion?.();
      if (!version || version < requiredVersion) {
        this.$router.push({
          name: "needupdate",
          params: { version: version, requiredVersion: requiredVersion },
        });
        return false;
      }
      return true;
    },
    startUp() {
      this.loadProfile();
      this.membership.refresh();
      bindDesktopWidgetHooks(this);
      if (this.supportsSchedules) {
        listenSchedules(utoolsFull, this.runScheduledCommand);
        this.refreshSchedules();
      }
      this.startUpOnce();
      this.utools.onPluginDetach?.(() => {
        this.acrylic = false;
      });
      this.utools.onPluginEnter((enter) => {
        // Dock 编辑和定位会接管路由，窗口外观仍需在每次进入时同步。
        this.refreshWindowAppearance();
        this.dockEntry.enter(enter, this.enterPlugin);
      });
      window.isAppVersion4() &&
        this.utools.onMainPush(
          async ({ code, payload }) => {
            let result = await this.runCommand(code, payload, 5000, "mainPush");
            return result.map((x) => {
              return {
                text: x,
              };
            });
          },
          ({ option }) => {
            window.quickcommand.writeClipboard(option.text);
            window.utools.showNotification("已复制");
          }
        );
      this.utools.onPluginOut(() => {
        this.dockEntry.leave();
        this.outPlugin();
      });
    },
    loadProfile() {
      let commonProfile = dbManager.getDB("cfg_profile");
      let nativeProfile = dbManager.getDB(
        "cfg_" + utools.getNativeId() + "_profile"
      );
      this.profile = Object.assign(
        window.lodashM.cloneDeep(this.profile),
        commonProfile
      );
      this.nativeProfile = Object.assign(
        window.lodashM.cloneDeep(this.nativeProfile),
        nativeProfile
      );
      window.qcRunManager?.setDisabledLogCodes?.(
        this.nativeProfile.disabledLogCodes || []
      );
    },
    saveProfile() {
      dbManager.putDB(window.lodashM.cloneDeep(this.profile), "cfg_profile");
      dbManager.putDB(
        window.lodashM.cloneDeep(this.nativeProfile),
        "cfg_" + utools.getNativeId() + "_profile"
      );
    },
    // 插件全生命周期只运行一次，主要针对多开的情况
    startUpOnce() {
      if (window.multiProcessDetection())
        return console.log("multiProcess Detected");
      autoStartDock(this);
      autoStartWidgets(this);
      // 计划任务
      window.lodashM.forIn(
        this.nativeProfile.crontabs,
        (cronExp, featureCode) => {
          if (!this.nativeTasks[featureCode])
            this.runCronTask(featureCode, cronExp);
        }
      );
      // 快捷命令服务
      if (this.nativeProfile.serverStatus) {
        window.quickcommandHttpServer().run(this.nativeProfile.serverPort);
        console.log("Server Start...");
      }
    },
    refreshWindowAppearance() {
      this.membership.refresh();
      this.acrylic = supportsAcrylic(
        this.utools.getAppVersion(),
        window.processPlatform,
        window.windowsBuild,
        this.utools.getWindowType?.()
      );
      this.$q.dark.set(utools.isDarkColors());
      syncWidgetDarkMode(this.$q.dark.isActive);
      this.applyGlass();
    },
    applyGlass() {
      const { acrylic, blur } = this.glass;
      document.body.classList.toggle("host-acrylic", acrylic);
      document.body.classList.toggle("panel-glass", blur > 0);
      document.body.style.setProperty("--glass-effect-strength", blur);
    },
    async enterPlugin(enter) {
      // 连续跳转命令时，重新挂载只在 mounted 中执行脚本的 CommandPage。
      if (this.$route.name === "command" && enter.from === "redirect")
        await this.$router.replace("/");
      this.$refs.view?.resumeAssistant?.();
      this.refreshSchedules();
      this.updateExp();
      this.enterData = enter;
      return this.$router.push(enter.code);
    },
    outPlugin() {
      // 退出时保存RunCode和RunComposer的命令
      if (["code", "composer"].includes(this.$route.name)) {
        let currentCommand = window.lodashM.cloneDeep(
          this.commandManager.state.currentCommand
        );

        if (this.$route.name === "composer") {
          currentCommand =
            this.commandManager.getLitedComposerCommand(currentCommand);
        }

        dbManager.putDB(currentCommand, `cfg_${this.$route.name}History`);
      }

      this.$router.push("/");
      this.saveProfile();
    },
    refreshSchedules() {
      if (!this.supportsSchedules) return;
      try {
        this.nativeTasks = listSchedules(utoolsFull);
      } catch (error) {
        console.error("读取 uTools 定时任务失败", error);
      }
    },
    async addSchedule(code, label, trigger) {
      if (this.supportsSchedules) {
        this.nativeTasks = await requestTask(utoolsFull, code, label, trigger);
        this.stopLocalTask(code);
      } else {
        this.runCronTask(code, trigger.cron);
        this.nativeProfile.crontabs[code] = trigger.cron;
      }
      this.saveProfile();
    },
    stopLocalTask(code) {
      this.cronJobs[code]?.stop();
      delete this.cronJobs[code];
      delete this.nativeProfile.crontabs[code];
    },
    deleteSchedule(code) {
      if (this.nativeTasks[code])
        this.nativeTasks = removeTask(utoolsFull, code);
      this.stopLocalTask(code);
      this.saveProfile();
    },
    async runScheduledCommand(code) {
      const command = dbManager.getDB("qc_" + code);
      if (!command.program) throw new Error("定时命令已删除");
      await executeScript(
        this,
        command,
        {
          log() {},
          info() {},
          warn() {},
          debug() {},
          clear() {},
          error: console.error,
        },
        undefined,
        { trigger: "schedule" }
      );
    },
    runCronTask(featureCode, cronExp) {
      this.cronJobs[featureCode]?.stop();
      this.cronJobs[featureCode] = Cron(cronExp, () => {
        this.runCommandSilently(featureCode);
      });
    },
    runCommand(featureCode, mainInput, timeout = false, trigger = "schedule") {
      return new Promise((resolve) => {
        const command = dbManager.getDB("qc_" + featureCode);
        if (!command?.program) return resolve([]);
        let settled = false;
        let timer = null;
        const done = (value) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          resolve(value);
        };
        const autoFinish = trigger === "schedule";
        const runContext = window.qcRunManager?.startRun({
          code: featureCode,
          name: command.features?.explain || featureCode,
          program: command.program,
          trigger,
          output: command.output || "",
          inputPreview: mainInput,
          autoFinishOnIdle: autoFinish,
        });
        if (timeout) {
          timer = setTimeout(() => {
            const msg = `超过${timeout}ms未响应`;
            runContext?.abort(msg, "timeout");
            done([msg]);
          }, timeout);
        }
        let commandCode =
          command.program === "quickcomposer"
            ? generateFlowsCode(command.flows)
            : command.cmd;
        if (mainInput)
          commandCode = commandCode.replace(/\{\{input\}\}/g, mainInput);
        if (["quickcommand", "quickcomposer"].includes(command.program)) {
          window.runCodeInSandbox(
            commandCode,
            (stdout, stderr) => {
              if (autoFinish) {
                // 旧版定时任务交由沙箱生命周期自动收敛，避免多行 log 提前结束
                done(stderr ? [stderr.toString()] : stdout);
                return;
              }
              if (stderr) {
                runContext?.finish({ status: "error", error: stderr });
                done([stderr.toString()]);
              } else {
                runContext?.finish({ status: "success" });
                done(stdout);
              }
            },
            {
              ...passwordContext(command),
              ...(mainInput === undefined ? {} : {
                enterData: { code: featureCode, type: "text", payload: mainInput },
              }),
            },
            { runContext }
          );
        } else {
          let option =
            command.program === "custom"
              ? command.customOptions || {}
              : this.programs[command.program] || {};
          option.scptarg = command.scptarg || "";
          option.charset = command.charset || {};
          window.runCodeFile(
            commandCode,
            option,
            false,
            (stdout, stderr) => {
              if (stderr) done([stderr.toString()]);
              else done([stdout]);
            },
            false,
            {
              runContext,
              ownsContext: true,
            }
          );
        }
      });
    },
    runCommandSilently(featureCode) {
      this.runCommand(featureCode, undefined, false, "schedule");
    },
    updateExp() {
      let exp = dbManager.getDB("cfg_exp");
      if (typeof exp !== "object") {
        exp += 1;
        dbManager.putDB(exp, "cfg_exp");
        return;
      }
      try {
        let statisticsData = dbManager.getDB("cfg_statisticsData");
        exp = Object.values(statisticsData)
          .map((x) => x.length)
          .reduce((x, y) => x + y);
        // 有BUG可能删不掉
        dbManager.delDB("cfg_statisticsData");
      } catch (error) {
        exp = 0;
      }
      dbManager.putDB(exp, "cfg_exp");
    },
    parseDate: (dateString) => {
      return {
        year: dateString.getFullYear(),
        month: dateString.getMonth() + 1,
        day: dateString.getDate(),
        hour: dateString.getHours(),
        minute: dateString.getMinutes(),
        second: dateString.getSeconds(),
      };
    },
    firstRun() {
      if (dbManager.getStorage("st_v300Inited")) return;
      this.firstVisit = true;
      // 删掉数据库内的默认命令
      dbManager.delAll("qc_default");
      dbManager.setStorage("st_v300Inited", true);
    },
    mixTheme(color, base) {
      if (this.themeOpacity === 100) return color;
      if (!this.themeOpacity) return base;
      const { r, g, b } = colors.blend(
        { ...colors.hexToRgb(color), a: this.themeOpacity },
        base
      );
      return colors.rgbToHex({ r, g, b });
    },
    getOpacityColor(color, percent) {
      return (
        color +
        parseInt(0xff * percent)
          .toString(16)
          .padStart(2, "0")
      );
    },
  },
  watch: {
    glass: { immediate: true, handler: "applyGlass" },
    accentColor: {
      immediate: true,
      handler(val) {
        this.setCssVar("primary", val);
        this.setCssVar("primary-opacity-5", this.getOpacityColor(val, 0.05));
        this.setCssVar("primary-opacity-10", this.getOpacityColor(val, 0.1));
        this.setCssVar("primary-opacity-20", this.getOpacityColor(val, 0.2));
        this.setCssVar("primary-opacity-30", this.getOpacityColor(val, 0.3));
        this.setCssVar("primary-opacity-40", this.getOpacityColor(val, 0.4));
        this.setCssVar("primary-opacity-50", this.getOpacityColor(val, 0.5));
      },
    },
  },
});
</script>
