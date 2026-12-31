<template>
  <div v-if="restricted" class="text-warning q-pa-sm">
    当前环境限制跨窗口访问，HTML 无法调用插件 API。
  </div>
  <iframe
    ref="frame"
    sandbox="allow-scripts allow-forms"
    :height="height"
    title="HTML 运行结果"
  ></iframe>
</template>

<script>
import { bindPageSpawn } from "../../plugin/lib/quickcommand/profile";

const frameStyle = `<style>
::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

::-webkit-scrollbar-thumb {
  border-radius: 10px;
  box-shadow: inset 0 0 5px rgba(0, 0, 0, 0.2);
  background: rgba(194, 194, 194, 0.4);
}

::-webkit-scrollbar-track {
  border-radius: 10px;
  box-shadow: inset 0 0 5px rgba(0, 0, 0, 0.2);
}
body {
  padding: 10px 20px;
  margin: 0;
}
</style>
`;

const CONSOLE_LEVELS = ["log", "info", "warn", "error", "debug"];

// 保持旧命令的同步调用和回调语义。cloneDeep 只复制数据，不隔离函数引用。
function createContext(runContext) {
  const notify = (level, icon) => (...args) => {
    if (runContext?.isAborted) return;
    runContext?.resume();
    if (level === "error") {
      runContext?.recordError(args.length === 1 ? args[0] : args.join(" "));
    } else {
      runContext?.appendLog({ level, stream: "console", args });
    }
    if (level === "log" || level === "error") {
      quickcommand.showMessageBox(args.join(" "), icon, 0);
    }
  };
  const onError = (err) => {
    if (runContext?.isAborted) return;
    runContext?.resume();
    runContext?.recordError(err);
    quickcommand.showMessageBox(
      err?.message || String(err || "未知错误"),
      "error",
      0
    );
  };
  const consoleProxy = {
    clear: () => runContext?.clearLogs(),
  };
  CONSOLE_LEVELS.forEach((level) => {
    consoleProxy[level] = notify(level, level === "error" ? "error" : "success");
  });

  const qcClone = window.lodashM.cloneDeep(quickcommand);
  if (runContext && typeof quickcommand.runCode === "function") {
    qcClone.runCode = (code, options = {}) => {
      if (runContext.isAborted) return Promise.reject(runContext.signal.reason);
      const opts =
        options && typeof options === "object"
          ? { ...options, runContext }
          : { runContext };
      return runContext.trackPromise(quickcommand.runCode(code, opts));
    };
  }

  return {
    quickcommand: qcClone,
    utools: window.lodashM.cloneDeep(utools),
    parent: undefined,
    console: consoleProxy,
    onerror: (message, source, line, col, err) => onError(err || message),
    __handleUnhandledRejection: onError,
  };
}

export default {
  props: {
    html: { type: String, required: true },
    initialHeight: Number,
    runId: String,
  },
  emits: ["resize"],
  data() {
    return {
      height: this.initialHeight || 0,
      restricted: false,
      runContext: null,
      rejectionHandler: null,
    };
  },
  mounted() {
    const frame = this.$refs.frame;
    this.runContext = this.runId
      ? window.qcRunManager?.getActiveRun?.(this.runId) || null
      : null;

    // Only explicit cancellation tears down the document and its own timers.
    this.runContext?.signal.addEventListener("abort", this.stopDocument, { once: true });
    // 部分 HTTP 开发环境禁止访问初始沙箱文档，保留普通页面预览。
    if (!frame.contentDocument) {
      this.restricted = true;
      this.height = 300;
      frame.addEventListener("load", this.onLoad, { once: true });
      frame.srcdoc = frameStyle + this.html;
      this.runContext?.appendLog({
        level: "warn",
        stream: "system",
        text: "当前环境限制跨窗口访问，无法注入插件 API 与捕获内部日志。",
      });
      return;
    }
    const win = frame.contentWindow;
    const context = createContext(this.runContext);
    this.disposeSpawn = bindPageSpawn(context.quickcommand, this.runContext);
    Object.assign(win, context);

    this.rejectionHandler = (event) => {
      context.__handleUnhandledRejection(event?.reason || "未捕获的 Promise 异常");
    };
    win.addEventListener("unhandledrejection", this.rejectionHandler);

    // 在 iframe 元素上监听，避免与命令自己的 window.onload 冲突。
    frame.addEventListener("load", this.onLoad, { once: true });

    // Chromium 132 导航到 Blob 后会丢失初始窗口的上下文。
    // 在沙箱内写入当前文档，保留脚本的解析顺序和注入的 API。
    const script = win.document.createElement("script");
    script.textContent = `(() => {
      const onerror = window.onerror;
      document.open();
      window.onerror = onerror;
      document.write(${JSON.stringify(frameStyle + this.html)});
      document.close();
    })();`;
    win.document.body.appendChild(script);
  },
  beforeUnmount() {
    this.disposeSpawn?.();
    const win = this.$refs.frame?.contentWindow;
    if (win && this.rejectionHandler) {
      try {
        win.removeEventListener("unhandledrejection", this.rejectionHandler);
      } catch {}
    }
    this.$refs.frame?.removeEventListener("load", this.onLoad);
    this.runContext?.signal.removeEventListener("abort", this.stopDocument);
    this.observer?.disconnect();
    if (this.runContext?.program === "html" && !this.runContext.isFinished) {
      this.runContext.finishWhenIdle();
    }
  },
  methods: {
    stopDocument() {
      this.disposeSpawn?.();
      this.observer?.disconnect();
      if (this.$refs.frame) this.$refs.frame.srcdoc = "";
    },
    onLoad() {
      // An interactive document can outlive the work it started.
      if (this.runContext?.program === "html") this.runContext.finishWhenIdle();
      const doc = this.$refs.frame.contentDocument;
      if (!doc?.body) return;
      if (utools.isDarkColors()) doc.body.style.color = "white";
      this.measure();
      this.observer = new ResizeObserver(this.measure);
      this.observer.observe(doc.body);
    },
    measure() {
      const doc = this.$refs.frame?.contentDocument;
      if (!doc?.body) return;
      let height = doc.documentElement.getBoundingClientRect().height;
      // 空页面只有上下内边距。绝对定位元素不一定撑开文档。
      if (height === 20) height = 0;
      for (const el of doc.body.getElementsByTagName("*")) {
        height = Math.max(height, el.scrollTop + el.offsetHeight || 0);
      }
      // 限制视口相对高度与 ResizeObserver 互相触发时的增长。
      height = Math.min(height, 10000);
      if (height === this.height) return;
      this.height = height;
      this.$emit("resize", height);
    },
  },
};
</script>

<style scoped>
iframe {
  border: 0;
  width: 100%;
  display: block;
}
</style>
