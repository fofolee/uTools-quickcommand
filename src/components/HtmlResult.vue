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

// 保持旧命令的同步调用和回调语义。cloneDeep 只复制数据，不隔离函数引用。
function createContext() {
  const notify =
    (icon) =>
    (...args) =>
      quickcommand.showMessageBox(args.join(" "), icon, 0);
  const error = notify("error");
  return {
    quickcommand: window.lodashM.cloneDeep(quickcommand),
    utools: window.lodashM.cloneDeep(utools),
    parent: undefined,
    console: { log: notify("success"), error },
    onerror: (message) => error(message),
  };
}

export default {
  props: {
    html: { type: String, required: true },
    initialHeight: Number,
  },
  emits: ["resize"],
  data() {
    return { height: this.initialHeight || 0, restricted: false };
  },
  mounted() {
    const frame = this.$refs.frame;
    // 部分 HTTP 开发环境禁止访问初始沙箱文档，保留普通页面预览。
    if (!frame.contentDocument) {
      this.restricted = true;
      this.height = 300;
      frame.srcdoc = frameStyle + this.html;
      return;
    }
    const win = frame.contentWindow;
    Object.assign(win, createContext());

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
    this.$refs.frame.removeEventListener("load", this.onLoad);
    this.observer?.disconnect();
  },
  methods: {
    onLoad() {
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
