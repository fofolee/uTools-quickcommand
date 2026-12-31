import { passwordContext } from "./composer/core/passwords";
import { checkHtml } from "./ai/htmlDiagnostics";
import { runDiagnostics } from "./composer/runDiagnostics";
import { scriptEnvironment } from "../../plugin/lib/run/environment";
import { iconBridge } from "./commandIcon";
import { isWidgetCommand } from "./commandRules";
import { runHtmlHeadless } from "./htmlSandboxRunner";
import { editorVersionStore as history } from "./editorVersionStore";
import { aiConversationStore } from "./aiConversationStore";
import { generateFlowsCode } from "js/composer/runtime";

// 定时任务、主框推送和 MCP 均等待脚本返回的 Promise 或外部进程退出。
export async function executeScript(app, command, logger, input, options = {}) {
  const source =
    command.program === "quickcomposer"
      ? generateFlowsCode(command.flows, options.trace)
      : command.cmd;
  const code =
    input === undefined
      ? source
      : source.replace(/\{\{input\}\}/g, () => input);

  const ownRunContext = !options.runContext && !!window.qcRunManager;
  const runContext =
    options.runContext ||
    window.qcRunManager?.startRun({
      code: command.features?.code || "",
      name: command.features?.explain || command.features?.code || "未命名命令",
      program: command.program,
      trigger: options.trigger || "schedule",
      output: command.output || "",
      inputPreview: input,
      autoFinishOnIdle: false,
    });

  const finishOwn = (opts) => {
    if (ownRunContext && runContext && !runContext.isFinished) {
      runContext.finishWhenIdle(opts);
    }
  };

  if (["quickcommand", "quickcomposer"].includes(command.program)) {
    try {
      await window.evalCodeInSandbox(
        code,
        {
          console: logger,
          ...passwordContext(command),
          ...(options.trace
            ? { [options.trace.name]: options.trace.probe }
            : {}),
          ...(input === undefined
            ? {}
            : {
                enterData: {
                  code: command.features?.code,
                  type: "text",
                  payload: input,
                },
              }),
        },
        { runContext }
      );
      if (ownRunContext) runContext.finishWhenIdle();
      else await runContext?.waitForIdle?.();
    } catch (err) {
      finishOwn({ status: "error", error: err });
      throw err;
    }
    return;
  }

  const option =
    command.program === "custom"
      ? command.customOptions
      : app.programs[command.program];
  if (
    !option?.bin &&
    !(command.program === "cmd" && window.processPlatform === "win32")
  ) {
    const err = Error("当前环境无法后台执行此命令");
    finishOwn({ status: "error", error: err });
    throw err;
  }

  await new Promise((resolve, reject) => {
    let settled = false;
    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    window.runCodeFile(
      code,
      {
        ...option,
        charset: command.charset || {},
        scptarg: command.scptarg || "",
        ...scriptEnvironment(app.nativeProfile),
      },
      false,
      (stdout, stderr) => {
        if (stdout) logger?.log?.(stdout);
        if (stderr) logger?.error?.(stderr);
      },
      false,
      {
        runContext,
        ownsContext: ownRunContext,
        onError: (err) => {
          settle(reject, err);
        },
        onExit: (status) => {
          if (status === 0) settle(resolve);
          else settle(reject, Error("退出码 " + status));
        },
      }
    );
  });
}

function serializable(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return String(value);
  }
}

export function createMcpBridge(app) {
  return {
    history,
    checkHtml,
    icons: iconBridge,
    async canvas(name, params) {
      const { callCanvas } = await import("./ai/mcpCanvas");
      return callCanvas(name, params);
    },
    removeHistory(code) {
      history.clearVersions(code);
      aiConversationStore.clearConversation(code);
      aiConversationStore.clearConversation("canvas:" + code);
    },
    async runCommand(
      command,
      input,
      timeout,
      trigger = "mcp",
      renderHtml = false,
      onStart
    ) {
      // 保留画布本地的逐节点回调。脚本试跑使用与桌面相同的解释器和 HTML 沙箱。
      const native = window.qcWeb?.remote?.preload?.webNative;
      if (native && trigger === "mcp" && command.program !== "quickcomposer") {
        if (!native.runCommand) throw Error("请重新打开开发版插件并刷新网页，以加载宿主试跑接口");
        return native.runCommand(command, input, timeout, renderHtml);
      }
      const start = Date.now();
      const trace =
        command.program === "quickcomposer" && trigger === "mcp"
          ? runDiagnostics(command.flows)
          : null;
      let htmlCheck;
      const logs = [],
        output = [];
      let timer,
        error,
        finished = false;
      const runContext = window.qcRunManager?.startRun({
        code: command.features?.code || "",
        name: command.features?.explain || command.features?.code || "MCP 命令",
        program: command.program,
        trigger,
        output: command.output || "",
        inputPreview: input ?? "",
        autoFinishOnIdle: false,
        managedCompletion: true,
      });

      const record =
        (level) =>
        (...values) => {
          if (finished) return;
          const args = values.map(serializable);
          logs.push({ level, args });
          if (level === "log") output.push(...args);
          if (level === "error") error ||= args.join(" ") || "脚本报告错误";
          if (command.program === "html") {
            runContext?.appendLog({ level, stream: "console", args });
          }
        };
      const logger = Object.fromEntries(
        ["log", "info", "warn", "error", "debug", "clear"].map((level) => [
          level,
          record(level),
        ])
      );
      async function execute() {
        if (command.program !== "html") {
          await executeScript(app, command, logger, input ?? "", {
            trace,
            trigger,
            runContext,
          });
          if (command.output !== "html" || finished) return;
          htmlCheck = checkHtml(command, output);
          if (htmlCheck.errors.length) error ||= htmlCheck.errors[0].error;
          if (error || !renderHtml) return;
          const page = output.filter((v) => typeof v === "string").join("\n");
          if (!page.trim()) throw Error("没有可渲染的 HTML 输出");
          htmlCheck.render = await runHtmlHeadless(page, {
            timeout: Math.max(1, timeout - (Date.now() - start)),
            logger: { ...logger, log: logger.info },
          });
          return;
        }
        const cmd = command.cmd.replace(/\{\{input\}\}/g, () => input ?? "");
        const render = await runHtmlHeadless(cmd, {
          isWidget: isWidgetCommand(command),
          logger,
          timeout,
        });
        htmlCheck = { render };
      }
      try {
        trace?.bind(runContext, onStart);
        await Promise.race([
          new Promise((_, reject) => {
            // 清理定时器后，被等待的 Promise 可能永远不会返回。
            runContext?.trackDisposer((reason) => {
              if (runContext.isAborted) reject(Error(reason));
            });
            timer = setTimeout(() => {
              const timeoutMsg = `超过${timeout}ms未响应，已终止`;
              runContext?.abort(timeoutMsg, "timeout");
              reject(Error(timeoutMsg));
            }, timeout);
          }),
          execute(),
        ]);
        if (runContext && !runContext.isFinished) {
          runContext.finish(error !== undefined ? { status: "error", error } : {});
        }
      } catch (e) {
        error = String(e?.message || e);
        if (runContext && !runContext.isFinished) {
          runContext.finish({ status: "error", error });
        }
      } finally {
        finished = true;
        clearTimeout(timer);
      }
      return {
        ok: error === undefined,
        code: command.features.code,
        output,
        logs,
        durationMs: Date.now() - start,
        ...(htmlCheck && { htmlCheck }),
        ...(trace && {
          recentNodes: trace.recent,
          lastNode: trace.recent.at(-1),
        }),
        ...(error !== undefined ? { error } : {}),
      };
    },
  };
}
