<template>
  <router-view v-slot="{ Component }">
    <!-- <transition name="fade"> -->
    <component ref="view" :is="Component" />
    <!-- </transition> -->
  </router-view>
  <QuickCommand />
</template>

<script>
import { defineComponent } from "vue";
import { setCssVar } from "quasar";
import { utoolsFull, dbManager } from "./js/utools.js";
import { useCommandManager } from "./js/commandManager.js";
import programmings from "./js/options/programs.js";
import defaultProfile from "./js/options/defaultProfile.js";
import Cron from "croner";
import { supportsAcrylic } from "./js/windowAppearance";
import {
  supportsSchedules,
  listSchedules,
  listenSchedules,
  requestTask,
  removeTask,
} from "./js/schedules";
import QuickCommand from "components/quickcommandUI/QuickCommand";
import { generateFlowsCode } from "js/composer/generateCode";
const { migrateStoredAIConfigs } = require("js/aiConfigUtils.js");

// import autoDetach from "./js/autoDetach.js";

export default defineComponent({
  components: { QuickCommand },
  name: "App",
  data() {
    return {
      commandManager: useCommandManager(),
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
      isVIP: false,
      acrylic: false,
    };
  },
  computed: {
    wallpaper() {
      return this.$q.dark.isActive
        ? this.profile.backgroundImgDark
        : this.profile.backgroundImgLight;
    },
    useHostAcrylic() {
      return this.acrylic && !this.wallpaper;
    },
  },
  created: function () {
    // 给 preload 里的 MCP 工具用的桥接（运行命令需要界面侧的命令运行器）
    window.qcBridge = {
      runCommand: async (command, input, timeout) => {
        if (command.program !== "html")
          return this.runCommand(command, input, timeout);
        const result = this.$refs.view?.$refs.result;
        if (this.$route.name !== "configuration" || !result)
          throw new Error("请先打开快捷命令主页再预览 HTML");
        result.runResult = [];
        command.cmd = command.cmd.replace(/\{\{input\}\}/g, () => input ?? "");
        await result.runCurrentCommand({ ...command, output: "html" });
        return ["已请求在插件中预览 HTML"];
      },
    };
    // Agent 改了命令后刷新列表
    window.addEventListener("qc:mcp-changed", () => {
      this.commandManager.getAllQuickCommands();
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
      if (this.supportsSchedules) {
        listenSchedules(utoolsFull, this.runScheduledCommand);
        this.refreshSchedules();
      }
      this.startUpOnce();
      this.utools.onPluginDetach?.(() => {
        this.acrylic = false;
      });
      this.utools.onPluginEnter((enter) => {
        this.enterPlugin(enter);
      });
      window.isAppVersion4() &&
        this.utools.onMainPush(
          async ({ code, payload }) => {
            let result = await this.runCommand(code, payload, 5000);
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
    enterPlugin(enter) {
      this.refreshSchedules();
      this.acrylic = supportsAcrylic(
        this.utools.getAppVersion(),
        window.processPlatform,
        window.windowsBuild,
        this.utools.getWindowType?.()
      );
      this.updateExp();
      this.$q.dark.set(utools.isDarkColors());
      this.enterData = enter;
      this.$router.push(enter.code);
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
      // 无输出脚本也要正常结束，异步编排的异常交由 uTools 记录。
      if (["quickcommand", "quickcomposer"].includes(command.program)) {
        const source =
          command.program === "quickcomposer"
            ? generateFlowsCode(command.flows)
            : command.cmd;
        await window.evalCodeInSandbox(source, {
          console: { log() {}, clear() {}, error: console.error },
        });
        return;
      }
      const option =
        command.program === "custom"
          ? command.customOptions
          : this.programs[command.program];
      if (!option?.bin) throw new Error("该命令无法在后台执行");
      await new Promise((resolve, reject) => {
        const child = window.runCodeFile(
          command.cmd,
          {
            ...option,
            charset: command.charset || {},
            scptarg: command.scptarg || "",
            envPath: this.nativeProfile.envPath,
            alias: this.nativeProfile.alias,
          },
          false,
          () => {}
        );
        child.once("error", reject);
        child.once("close", (status) =>
          status === 0 ? resolve() : reject(new Error("退出码 " + status))
        );
      });
    },
    runCronTask(featureCode, cronExp) {
      this.cronJobs[featureCode]?.stop();
      this.cronJobs[featureCode] = Cron(cronExp, () => {
        this.runCommandSilently(featureCode);
      });
    },
    runCommand(target, mainInput, timeout = false) {
      // MCP 已校验并读取命令，其他入口仍按 featureCode 查询。
      const fromMcp = typeof target !== "string";
      return new Promise((reslove, reject) => {
        timeout &&
          setTimeout(() => {
            const message = `超过${timeout}ms未响应`;
            if (fromMcp) reject(new Error(message));
            else reslove([message]);
          }, timeout);
        const command = fromMcp ? target : dbManager.getDB("qc_" + target);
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
              if (fromMcp && stderr) return reject(new Error(String(stderr)));
              reslove(stderr ? [stderr.toString()] : stdout);
            },
            fromMcp ? { enterData: { type: "text", payload: mainInput } } : {}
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
              if (fromMcp && stderr) return reject(new Error(String(stderr)));
              stderr && reslove([stderr.toString()]);
              reslove([stdout]);
            },
            false
          );
        }
      });
    },
    runCommandSilently(featureCode) {
      this.runCommand(featureCode);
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
      window.showUb.help();
      // 删掉数据库内的默认命令
      dbManager.delAll("qc_default");
      dbManager.setStorage("st_v300Inited", true);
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
    useHostAcrylic(enabled) {
      document.body.classList.toggle("host-acrylic", enabled);
    },
    // 监听 glassEffect 值变化
    "profile.glassEffect": {
      immediate: true,
      handler(val) {
        document.body.classList.toggle("panel-glass", val > 0);
        document.body.style.setProperty("--glass-effect-strength", val);
      },
    },
    // 监听 primaryColor 值变化
    "profile.primaryColor": {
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
