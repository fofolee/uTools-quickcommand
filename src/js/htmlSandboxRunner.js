import {
  WIDGET_BLOCKED_APIS,
  omitQuickcommandApis,
} from "../../plugin/lib/quickcommand/profile";

function formatError(err) {
  if (!err) return "未知错误";
  if (typeof err === "string") return err;
  return err.message || String(err);
}

/**
 * 在不可见的隐藏沙箱 iframe 中静默执行 HTML（含桌面组件），
 * 将 console / onerror / unhandledrejection / showMessageBox 重定向到 logger，
 * 避免在 Agent 或 MCP 调用时弹出插件结果窗口或预览窗。
 */
export async function runHtmlHeadless(
  html,
  { isWidget = false, logger, settleMs = 350, timeout = 10000 } = {}
) {
  const frame = document.createElement("iframe");
  frame.sandbox = "allow-scripts allow-forms";
  frame.title = "HTML 静默执行沙箱";
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText =
    "position:fixed;left:-9999px;top:-9999px;width:360px;height:240px;border:0;opacity:0;pointer-events:none;visibility:hidden;";
  document.body.appendChild(frame);

  let loadTimer;
  let settleTimer;
  let hasActivity = false;
  const startedAt = Date.now();
  const pendingRuns = new Set();
  const wrapLogger = (level, ...args) => {
    hasActivity = true;
    logger?.[level]?.(...args);
  };

  try {
    const win = frame.contentWindow;
    if (!frame.contentDocument || !win) {
      throw new Error("当前环境限制跨窗口访问，无法在隐藏沙箱中执行 HTML");
    }

    const baseQuickcommand = {
      ...window.quickcommand,
      showMessageBox: (...args) => wrapLogger("log", ...args),
    };
    const injectedQuickcommand = isWidget
      ? omitQuickcommandApis(
          baseQuickcommand,
          WIDGET_BLOCKED_APIS,
          (value) => window.lodashM.cloneDeep(value)
        )
      : window.lodashM.cloneDeep(baseQuickcommand);

    if (typeof injectedQuickcommand.runCode === "function") {
      const originalRunCode = injectedQuickcommand.runCode;
      injectedQuickcommand.runCode = (...args) => {
        const promise = Promise.resolve().then(() => originalRunCode(...args));
        pendingRuns.add(promise);
        promise.finally(() => pendingRuns.delete(promise));
        return promise;
      };
    }

    Object.assign(win, {
      quickcommand: injectedQuickcommand,
      utools: window.lodashM.cloneDeep(window.utools),
      parent: undefined,
      console: {
        log: (...args) => wrapLogger("log", ...args),
        info: (...args) => wrapLogger("info", ...args),
        warn: (...args) => wrapLogger("warn", ...args),
        error: (...args) => wrapLogger("error", ...args),
        debug: (...args) => wrapLogger("debug", ...args),
        clear: () => wrapLogger("clear"),
      },
      onerror: (message) => wrapLogger("error", formatError(message)),
    });
    win.addEventListener("unhandledrejection", (event) => {
      wrapLogger("error", formatError(event?.reason));
    });

    const loadDone = new Promise((resolve) => {
      const finish = () => {
        clearTimeout(loadTimer);
        resolve();
      };
      frame.addEventListener("load", finish, { once: true });
      loadTimer = setTimeout(finish, Math.max(200, Math.min(timeout, 3000)));
    });

    const script = win.document.createElement("script");
    script.textContent = `(() => {
      const onerror = window.onerror;
      document.open();
      window.onerror = onerror;
      document.write(${JSON.stringify(String(html || ""))});
      document.close();
    })();`;
    win.document.body.appendChild(script);

    await loadDone;
    const waitMs = Math.max(0, Math.min(settleMs, timeout));
    if (waitMs > 0) {
      await new Promise((resolve) => {
        settleTimer = setTimeout(resolve, waitMs);
      });
    }

    // 若页面发起了异步 quickcommand.runCode，在剩余超时预算内等待完成以收集日志与报错。
    while (pendingRuns.size > 0) {
      const remaining = timeout - (Date.now() - startedAt);
      if (remaining <= 0) break;
      let drainTimer;
      await Promise.race([
        Promise.allSettled([...pendingRuns]),
        new Promise((resolve) => {
          drainTimer = setTimeout(resolve, remaining);
        }),
      ]);
      clearTimeout(drainTimer);
      if (pendingRuns.size === 0) {
        const tailMs = Math.max(0, Math.min(80, timeout - (Date.now() - startedAt)));
        if (tailMs > 0) {
          await new Promise((resolve) => {
            settleTimer = setTimeout(resolve, tailMs);
          });
        }
      }
    }

    if (!hasActivity) {
      const text = (frame.contentDocument?.body?.innerText || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 300);
      logger?.log(
        text ? `HTML 已在隐藏沙箱中执行，文本摘要：${text}` : "HTML 已在隐藏沙箱中加载执行"
      );
    }
  } finally {
    clearTimeout(loadTimer);
    clearTimeout(settleTimer);
    frame.remove();
  }
}
