import "ses";
import axios from "axios";
import fs from "fs";
import path from "path";
import { createRunManager, createLogStore } from "../../../plugin/lib/run";
import { runSandboxCode } from "../../../plugin/lib/run/sandboxRunner";
export function runtime() {
  const manager = createRunManager({
    logStore: createLogStore({ getDir: () => "/logs" }),
  });
  function run(
    code,
    callback,
    addVars = {},
    options = {},
    awaitResult = false
  ) {
    const utools = window.getuToolsLite();
    const runContext =
      options.runContext ||
      manager.startRun({
        name: "Web 脚本",
        program: "quickcommand",
        autoFinishOnIdle: true,
        ...options,
      });
    let { quickcomposer, quickcommand } = window;
    if (window.qcWeb?.remote) {
      const session =
        runContext.program === "quickcomposer"
          ? window.qcWeb.remote.preload?.webNative?.composerSession?.()
          : null;
      if (session) {
        runContext.trackDisposer(() => session.close(runContext.isAborted));
        quickcomposer = Object.create(quickcomposer, {
          browser: { value: session.browser, enumerable: true },
        });
      }
      // 旧版代理也不能传递浏览器端的 AbortSignal。
      const ask = session?.askAI || quickcommand.askAI;
      quickcommand = {
        ...quickcommand,
        askAI: (content, config, options) => {
          const remoteOptions = { ...options };
          delete remoteOptions.signal;
          return ask(content, config, remoteOptions);
        },
      };
    }
    return runSandboxCode({
      code,
      baseQuickcommand: quickcommand,
      callback,
      addVars,
      awaitResult,
      runContext,
      sandboxBase: {
        utools,
        quickcomposer,
        Buffer,
        fs,
        path,
        fetch: fetch.bind(window),
        axios,
        Audio,
        AbortController,
        AbortSignal,
        URL,
        URLSearchParams,
        TextDecoder,
        TextEncoder,
        Blob,
        FormData,
        copyTo: utools.copyText,
        message: utools.showNotification,
        visit: utools.shellOpenExternal,
      },
    });
  }
  return {
    qcRunManager: manager,
    runCodeInSandbox: run,
    evalCodeInSandbox: (code, vars, options) =>
      run(code, null, vars, options, true),
    runCodeFile(
      code,
      options,
      terminal,
      callback,
      async,
      { runContext, onError } = {}
    ) {
      const err = Error("浏览器不支持本机外部程序，请使用开发版插件运行");
      runContext?.finish({ status: "error", error: err });
      callback?.(null, err.message);
      onError?.(err);
    },
  };
}
