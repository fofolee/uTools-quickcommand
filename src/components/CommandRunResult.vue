<template>
  <div>
    <q-dialog
      v-model="isResultShow"
      :position="fromUtools ? 'top' : 'bottom'"
      @hide="handleDialogHide"
      :maximized="fromUtools"
      :transition-duration="fromUtools ? 0 : 200"
    >
      <q-card
        :style="{
          maxWidth: fromUtools ? '100%' : '700px',
          width: fromUtools ? '100%' : '700px',
          overflow: 'hidden',
        }"
        class="command-run-result"
      >
        <div
          v-if="!(enableHtml && fromUtools)"
          :style="{
            height: headerHeight + 'px',
          }"
          class="flex items-center justify-between"
        >
          <div class="row items-center no-wrap">
            <q-avatar :size="`${headerHeight}`">
              <q-spinner-dots v-if="isRunning" color="primary" size="20px" />
              <q-icon v-else-if="wasStopped" name="stop_circle" color="grey" size="sm" />
              <q-icon
                v-else
                :class="runResultStatus ? 'text-green' : 'text-red'"
                :name="runResultStatus ? 'task_alt' : 'error'"
                size="sm"
              ></q-icon>
            </q-avatar>
            <span class="text-weight-bold text-h7">{{
              isRunning ? "正在运行..." : wasStopped ? "已请求停止" : "运行结果"
            }}</span>
          </div>
          <ResultMenu
            class="q-pa-sm"
            :stretch="true"
            :running="isRunning"
            :runResult="runResult"
            :closebtn="!fromUtools"
            :textbtn="!enableHtml"
            :imagebtn="!enableHtml && isDataUrl"
            @stop="abortActiveRun('已请求停止命令')"
            @showImg="showBase64Img"
            @updateResult="runResult = $event"
            :style="{
              height: headerHeight + 'px',
            }"
          />
        </div>
        <div
          :style="{ maxHeight: maxHeight - headerHeight + 'px' }"
          class="scroll"
        >
          <div v-if="silentPid && !runResult.length" class="q-px-md q-py-sm text-grey">
            子进程 PID {{ silentPid }} · {{ isRunning ? "暂无输出" : "无输出" }}
          </div>
          <ResultArea
            v-else-if="isResultShow"
            @frameLoad="frameLoad"
            :frameInitHeight="frameInitHeight"
            :enableHtml="enableHtml"
            :runResultStatus="runResultStatus"
            :runResult="runResult"
            :runId="currentRunId"
            :key="resultVersion"
            @mouseup="selectHandler"
          />
          <q-resize-observer @resize="autoHeight" debounce="0" />
        </div>
        <q-menu v-if="selectText" touch-position @before-hide="clearSelect">
          <ResultMenu :dense="true" :selectText="selectText" :textbtn="true" />
        </q-menu>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
import { prepareCommand, executeCommand } from "js/commandExecution";
import { isWidgetCommand } from "js/commandRules";
import { manualEntry } from "js/manualEntry";
import outputTypes from "js/options/outputTypes.js";
import specialVars from "js/options/specialVars.js";
import ResultArea from "components/ResultArea.vue";
import ResultMenu from "components/popup/ResultMenu.vue";

export default {
  components: { ResultArea, ResultMenu },
  data() {
    return {
      isResultShow: false,
      selectText: null,
      runResult: [],
      runResultStatus: true,
      subInputValue: "",
      ctrlCListener: null,
      quickcommandListener: null,
      history: [],
      historyIdx: null,
      enableHtml: false,
      frameInitHeight: 0,
      activeRun: null,
      currentRunId: "",
      isRunning: false,
      wasStopped: false,
      lastEarlyExit: false,
      lastStderr: "",
      unsubscribeRun: null,
      resultVersion: 0,
      generation: 0,
      silentPid: null,
      silentTimer: null,
      urlReg:
        /^((ht|f)tps?):\/\/([\w\-]+(\.[\w\-]+)*\/)*[\w\-]+(\.[\w\-]+)*\/?(\?([\w\-\.,@?^=%&:\/~\+#]*)+)?/,
    };
  },
  computed: {
    fromUtools() {
      return this.$route.name === "command";
    },
    needTempPayload() {
      return !["command", "code", "composer"].includes(this.$route.name);
    },
    maxHeight() {
      return this.fromUtools ? 600 : 400;
    },
    headerHeight() {
      return this.enableHtml && this.fromUtools ? 0 : 40;
    },
    isDataUrl() {
      return this.runResult.join("").includes("data:image/");
    },
  },
  methods: {
    // 运行命令
    async runCurrentCommand(currentCommand) {
      const command = prepareCommand(currentCommand);
      if (
        this.needTempPayload &&
        command.features?.cmds &&
        !isWidgetCommand(command)
      ) {
        const entry = await manualEntry(command.features);
        if (!entry) return;
        this.$root.enterData = entry;
      }
      // 如果命令包含子输入框，则设置子输入框
      if (command.cmd.includes("{{subinput")) return this.setSubInput(command);
      this.fire(command);
    },
    async fire(currentCommand) {
      this.clearRunSubscription();
      const generation = ++this.generation;
      this.wasStopped = false;
      this.silentPid = null;
      this.lastStderr = "";
      this.enableHtml = currentCommand.output === "html";
      let { outPlugin, action } = outputTypes[currentCommand.output];
      let earlyExit = this.fromUtools && outPlugin;
      this.lastEarlyExit = earlyExit;
      // 对于本身就没有输出的命令，无法确认命令是否执行完成，所以干脆提前退出插件
      // 弊端就是如果勾选了隐藏后台就完全退出的话，会造成命令直接中断
      if (outPlugin) {
        utools.hideMainWindow();
        !earlyExit || setTimeout(utools.outPlugin, 500);
      }
      let resultOpts = { outPlugin, action, earlyExit };
      const isExternal = ![
        "quickcommand",
        "quickcomposer",
        "html",
      ].includes(currentCommand.program);
      const handle = executeCommand(
        currentCommand,
        this.$root.enterData,
        this.$root.nativeProfile,
        (stdout, stderr) =>
          generation === this.generation && (currentCommand.program === "html"
            ? this.showRunResult(stdout, true)
            : this.handleResult(stdout, stderr, { ...resultOpts, isExternal })),
        {
          trigger: "manual",
          onExit: (exitCode, signal) => {
            if (currentCommand.program === "html") return;
            if (exitCode !== null && exitCode !== 0) {
              if (!this.lastStderr) {
                const msg = `进程异常退出（退出码 ${exitCode}${
                  signal ? `，信号 ${signal}` : ""
                }）`;
                resultOpts.earlyExit
                  ? alert(msg)
                  : this.showRunResult(msg, false);
              } else if (!resultOpts.earlyExit) {
                this.runResultStatus = false;
              }
            } else if (exitCode === 0 && this.lastStderr && !resultOpts.earlyExit) {
              this.runResultStatus = true;
            }
          },
          onError: (err) => {
            this.lastStderr = err?.message || String(err);
          },
        }
      );
      this.activeRun = handle;
      this.currentRunId = handle?.runId || "";
      this.isRunning = !!handle?.runContext && !handle.runContext.isFinished;
      // Only show a silent process for a normal text result. Never synthesize
      // stdout or obscure input dialogs for other commands.
      const watchProcess = () => {
        if (currentCommand.output !== "text" || this.silentTimer || this.isResultShow) return;
        this.silentTimer = setTimeout(() => {
          this.silentTimer = null;
          const pid = handle.runContext?.activePids?.[0];
          if (!pid || !this.isRunning || this.runResult.length || this.generation !== generation) return;
          this.silentPid = pid;
          this.isResultShow = true;
          this.$nextTick(() => this.autoHeight({ height: 48 }));
        }, 500);
      };
      if (this.currentRunId && window.qcRunManager?.subscribe) {
        watchProcess();
        this.unsubscribeRun = window.qcRunManager.subscribe((event) => {
          if (event.runId !== this.currentRunId) return;
          if (event.type === "resume") this.isRunning = true;
          if (event.type === "resume" || event.type === "log") watchProcess();
          if (event.type === "finish") {
            this.isRunning = false;
            this.wasStopped = event.detail?.status === "aborted";
            if (event.detail?.status === "error" || event.detail?.status === "timeout") {
              this.runResultStatus = false;
            }
            if (handle.runContext.isAborted) this.clearRunSubscription();
          }
        });
      }
      if (handle?.runId) {
        this.listenStopSign();
      }
    },
    listenStopSign() {
      if (this.ctrlCListener) {
        document.removeEventListener("keydown", this.ctrlCListener);
      }
      // ctrl c 终止
      this.ctrlCListener = (e) => {
        if (e.key === "c" && e.ctrlKey && this.isRunning) {
          this.abortActiveRun("已请求停止命令");
        }
      };
      document.addEventListener("keydown", this.ctrlCListener);
    },
    abortActiveRun(reason = "已请求停止命令") {
      if (!this.activeRun?.stop) return;
      const stopped = this.activeRun.stop(reason);
      if (stopped) {
        this.isRunning = false;
        quickcommand.showMessageBox(reason);
      }
      this.clearRunSubscription();
      if (this.ctrlCListener) {
        document.removeEventListener("keydown", this.ctrlCListener);
        this.ctrlCListener = null;
      }
    },
    clearRunSubscription() {
      clearTimeout(this.silentTimer);
      this.silentTimer = null;
      if (this.unsubscribeRun) {
        this.unsubscribeRun();
        this.unsubscribeRun = null;
      }
    },
    // 子输入框
    setSubInput(currentCommand) {
      this.fromUtools && utools.setExpendHeight(0);
      let matched = specialVars.subinput.match.exec(currentCommand.cmd);
      let placeholder = matched?.[1]?.slice(1) || "↩ 执行命令，↑↓ 切换历史";
      utools.setSubInput(({ text }) => {
        this.subInputValue = text;
      }, placeholder);
      let querySubInput = () => {
        let command = window.lodashM.cloneDeep(currentCommand);
        command.cmd = currentCommand.cmd.replace(
          specialVars.subinput.match,
          this.subInputValue
        );
        this.history.push(this.subInputValue);
        this.historyIdx = this.history.length;
        utools.setSubInputValue("");
        this.clear();
        this.fire(command);
      };
      // 自动粘贴的情况下自动执行
      setTimeout(() => {
        if (this.subInputValue) querySubInput();
      }, 100);
      let listener = (event) => {
        event.preventDefault();
        switch (event.keyCode) {
          case 13:
            querySubInput();
            break;
          case 38:
            if (!this.history.length) break;
            this.historyIdx = Math.max(0, this.historyIdx - 1);
            utools.setSubInputValue(this.history[this.historyIdx] || "");
            break;
          case 40:
            if (this.historyIdx === this.history.length) break;
            this.historyIdx = Math.min(
              this.history.length - 1,
              this.historyIdx + 1
            );
            utools.setSubInputValue(this.history[this.historyIdx] || "");
          default:
            break;
        }
      };
      this.$root.subInputEvent = ["keydown", listener, true];
      document.addEventListener(...this.$root.subInputEvent);
    },
    handleResult(stdout, stderr, options) {
      if (stderr) {
        this.lastStderr = String(stderr);
        if (options.isExternal) {
          // 外部命令可能把进度输出到 stderr，最终成功/失败状态由 onExit(exitCode) 决定
          return options.earlyExit
            ? alert(stderr)
            : this.showRunResult(stderr, true);
        }
        return options.earlyExit
          ? alert(stderr)
          : this.showRunResult(stderr, false);
      }
      !options.action(stdout?.toString()) || this.showRunResult(stdout, true);
    },
    // 显示运行结果
    async showRunResult(content, isSuccess) {
      if (content.__clearQuickcommandRunResult) {
        this.runResult = [];
      } else {
        const generation = this.generation;
        try {
          content = await this.handleContent(content);
        } catch (err) {
          if (generation !== this.generation) return;
          this.activeRun?.runContext?.recordError(err);
          this.activeRun?.runContext?.finishWhenIdle();
          this.enableHtml = false;
          isSuccess = false;
          content = [String(err)];
        }
        if (generation !== this.generation) return;
        this.runResult = this.runResult.concat(content);
      }
      this.runResultStatus = isSuccess;
      // 刷新组件
      this.resultVersion++;
      this.isResultShow = true;
      this.autoScroll();
    },
    async handleContent(content) {
      if (!window.lodashM.isArray(content)) content = [content];
      if (this.enableHtml) content = await this.cacheScript(content);
      return content;
    },
    // 根据输出自动滚动及调整 utools 高度
    autoHeight(e) {
      if (!this.fromUtools) return;
      let pluginHeight =
        e.height + this.headerHeight < this.maxHeight
          ? e.height + this.headerHeight
          : this.maxHeight;
      utools.setExpendHeight(pluginHeight);
    },
    autoScroll() {
      if (this.enableHtml) return;
      this.$nextTick(() => {
        let results = document.querySelectorAll(".result");
        if (!results.length) return;
        results[results.length - 1].scrollIntoView({
          block: "end",
          behavior: "smooth",
        });
      });
    },
    handleDialogHide() {
      // 用户手动关闭结果窗时终止仍在运行的任务
      if (this.isRunning && this.activeRun?.stop) {
        this.activeRun.stop("结果窗口已关闭，任务终止");
      }
      this.stopRun();
    },
    stopRun() {
      this.generation++;
      this.clearRunSubscription();
      this.isRunning = false;
      this.activeRun = null;
      this.currentRunId = "";
      this.runResult = [];
      utools.removeSubInput();
      if (!!this.$root.subInputEvent) {
        this.subInputValue = "";
        document.removeEventListener(...this.$root.subInputEvent);
      }
      this.clear();
      this.frameInitHeight = 0;
    },
    clear() {
      if (this.ctrlCListener) {
        document.removeEventListener("keydown", this.ctrlCListener);
        this.ctrlCListener = null;
      }
      quickcommand.removeListener();
      quickcommand.closeWaitButton();
    },
    frameLoad(initHeight) {
      this.frameInitHeight = initHeight;
    },
    // 预先下载远程脚本
    async cacheScript(content) {
      let html = quickcommand.htmlParse(content.join(""));
      let scriptDoms = html.querySelectorAll("script");
      for (let i = 0; i < scriptDoms.length; i++) {
        let src = scriptDoms[i].src;
        if (!this.urlReg.test(src)) continue;
        let dest = window.getQuickcommandTempFile("js", "remoteScript_" + i);
        await quickcommand.downloadFile(src, dest);
        scriptDoms[i].src = "file://" + dest;
      }
      return [html.documentElement.innerHTML];
    },
    selectHandler() {
      this.selectText = window.getSelection().toString().trim();
    },
    clearSelect() {
      window.getSelection().removeAllRanges();
      this.selectText = null;
    },
    showBase64Img(imgs) {
      this.runResult = [];
      this.enableHtml = true;
      this.showRunResult(imgs, true);
    },
  },
  unmounted() {
    // 静默后台命令（earlyExit）在 outPlugin 切路由时继续在后台收尾，不误杀任务
    if (!this.lastEarlyExit && this.isRunning && this.activeRun?.stop) {
      this.activeRun.stop("界面已切换，任务终止");
    }
    this.stopRun();
  },
};
</script>

<style scoped>
.command-run-result {
  background-color: var(--utools-bg-color);
}
</style>
