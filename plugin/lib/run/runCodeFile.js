const { localEnvironment } = require("./environment");
const fs = require("fs");
const child_process = require("child_process");
const iconv = require("iconv-lite");
const createTerminalCommand = require("./createTerminalCommand");
const { getQuickcommandTempFile } = require("../files/paths");
const programs = require("./programs");
const { createTerminator } = require("./processKill");

function ensureShellPath(host = global.utools) {
  const isWin = host?.isWindows ? host.isWindows() : process.platform === "win32";
  const isMac = host?.isMacOS
    ? host.isMacOS()
    : host?.isMacOs
    ? host.isMacOs()
    : process.platform === "darwin";
  const current = process.env.PATH || "";
  const parts = current ? current.split(":") : [];
  const prepend = (dir) => {
    if (!parts.includes(dir)) parts.unshift(dir);
  };
  if (!isWin) {
    prepend("/usr/local/sbin");
    prepend("/usr/local/bin");
  }
  if (isMac) {
    prepend("/opt/homebrew/sbin");
    prepend("/opt/homebrew/bin");
  }
  if (!isWin) {
    process.env.PATH = parts.join(":");
  }
}

const buildCommandLine = (bin, argv, script, scptarg, host) => {
  const isWin = host?.isWindows ? host.isWindows() : process.platform === "win32";
  if (bin.slice(-7) === "csc.exe") {
    const outFile = script.slice(0, -2) + "exe";
    return `${bin} ${argv} /out:"${outFile}" "${script}" && "${outFile}" ${scptarg}`;
  }

  if (bin === "gcc") {
    const suffix = isWin ? ".exe" : "";
    const outFile = script.slice(0, -2) + suffix;
    return `${bin} ${argv} "${script.slice(0, -2)}" "${script}" && "${outFile}" ${scptarg}`;
  }

  if (isWin && bin === "bash") {
    const wslPath = script.replace(/\\/g, "/").replace(/C:/i, "/mnt/c");
    return `wsl -e ${bin} ${argv} "${wslPath}" ${scptarg}`;
  }

  return `${bin} ${argv} "${script}" ${scptarg}`;
};

const safeUnlink = (filePath) => {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {}
};

function createStreamDecoder(encoding) {
  const enc = encoding || "utf8";
  try {
    return iconv.getDecoder(enc);
  } catch {
    return iconv.getDecoder("utf8");
  }
}

const handleProcessOutput = (
  child,
  charset,
  callback,
  realTime,
  cleanup,
  hooks = {}
) => {
  const { runContext, onExit, onError, ownsContext = false } = hooks;
  const logger = runContext?.trigger === "widget" ? null : runContext;
  const chunks = [];
  const errChunks = [];
  const stdoutDecoder = realTime ? createStreamDecoder(charset.outputCode) : null;
  const stderrDecoder = realTime ? createStreamDecoder(charset.outputCode) : null;
  let finished = false;
  let spawnError = null;

  const decodeBuffer = (buffers) => {
    if (!buffers.length) return "";
    const merged = Buffer.concat(buffers);
    return charset.outputCode
      ? iconv.decode(merged, charset.outputCode)
      : merged.toString("utf8");
  };

  const finalizeCallback = (stdout, stderr) => {
    if (finished) return;
    finished = true;
    cleanup?.();
    callback?.(stdout, stderr);
  };

  const finishContext = ({ exitCode = null, signal = null, err = null } = {}) => {
    if (!runContext || !ownsContext) return;
    if (runContext.isFinished) return;
    if (err) {
      runContext.finish({ status: "error", exitCode, signal, error: err });
      return;
    }
    if (exitCode !== null && exitCode !== 0) {
      runContext.finish({
        status: "error",
        exitCode,
        signal,
        error: `进程异常退出（退出码 ${exitCode}${signal ? `，信号 ${signal}` : ""}）`,
      });
      return;
    }
    runContext.finish({ status: "success", exitCode, signal });
  };

  if (child.pid && runContext) {
    runContext.trackPid(child.pid, child.terminate);
  }

  child.stdout?.on("data", (chunk) => {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (realTime) {
      const text = stdoutDecoder.write(buf);
      if (text) {
        logger?.appendLog({ level: "log", stream: "stdout", text });
        callback?.(text, null);
      }
    } else {
      chunks.push(buf);
    }
  });

  child.stderr?.on("data", (errChunk) => {
    const buf = Buffer.isBuffer(errChunk) ? errChunk : Buffer.from(errChunk);
    if (realTime) {
      const text = stderrDecoder.write(buf);
      if (text) {
        logger?.appendLog({ level: "error", stream: "stderr", text });
        callback?.(null, text);
      }
    } else {
      errChunks.push(buf);
    }
  });

  child.on("error", (err) => {
    spawnError = err;
    const message = err?.message || String(err);
    if (child.pid && runContext) runContext.untrackPid(child.pid);
    runContext?.recordError(err);
    onError?.(err);
    if (realTime) {
      cleanup?.();
      callback?.(null, message);
      finishContext({ err });
    } else {
      finalizeCallback(decodeBuffer(chunks), message);
      finishContext({ err });
    }
  });

  child.on("close", (exitCode, signal) => {
    if (child.pid && runContext) runContext.untrackPid(child.pid);
    if (realTime) {
      const tailOut = stdoutDecoder.end();
      const tailErr = stderrDecoder.end();
      if (tailOut) {
        logger?.appendLog({ level: "log", stream: "stdout", text: tailOut });
        callback?.(tailOut, null);
      }
      if (tailErr) {
        logger?.appendLog({ level: "error", stream: "stderr", text: tailErr });
        callback?.(null, tailErr);
      }
      cleanup?.();
    } else {
      const stdout = decodeBuffer(chunks);
      const stderr = decodeBuffer(errChunks);
      if (stdout) {
        logger?.appendLog({ level: "log", stream: "stdout", text: stdout });
      }
      if (stderr) {
        logger?.appendLog({ level: "error", stream: "stderr", text: stderr });
      }
      finalizeCallback(stdout, stderr);
    }
    onExit?.(exitCode, signal);
    if (!spawnError) {
      finishContext({ exitCode, signal });
    }
  });
};

function runCodeFile(
  cmd,
  option,
  terminalOptions,
  callback,
  realTime = true,
  hooks = {}
) {
  const { bin, argv, ext, charset = {}, scptarg = "", envPath, alias } = option;
  const script = getQuickcommandTempFile(ext);
  const host = typeof window !== "undefined" ? window.utools : global.utools;
  const isWin = host?.isWindows ? host.isWindows() : process.platform === "win32";

  const shouldUseCRLF = ["bat", "ps1"].includes(ext);
  const normalizedCmd = shouldUseCRLF
    ? cmd.replace(/\r?\n/g, "\r\n")
    : cmd.replace(/\r\n/g, "\n");
  const processedCmd = charset.scriptCode
    ? iconv.encode(normalizedCmd, charset.scriptCode)
    : normalizedCmd;
  fs.writeFileSync(script, processedCmd);

  let cmdline = buildCommandLine(bin, argv, script, scptarg, host);
  const tempFiles = [script];
  if (bin.slice(-7) === "csc.exe") {
    tempFiles.push(script.slice(0, -2) + "exe");
  } else if (bin === "gcc") {
    tempFiles.push(script.slice(0, -2) + (isWin ? ".exe" : ""));
  }

  const processEnv = { ...process.env };
  if (envPath) processEnv.PATH = envPath;
  if (alias) cmdline = `${alias}\n${cmdline}`;
  if (terminalOptions) {
    cmdline = createTerminalCommand(cmdline, terminalOptions);
  }

  // 监控脚本可能包含多级管道。独立进程组允许窗口卸载时同步通知所有成员。
  const grouped = !isWin && !terminalOptions && hooks.processGroup;
  const child = child_process.spawn(cmdline, {
    detached: !!grouped,
    encoding: "buffer",
    shell: true,
    env: processEnv,
  });

  child.terminate = createTerminator(child, grouped);

  console.log("Running: " + bin);
  const cleanup = terminalOptions
    ? null
    : () => tempFiles.forEach(safeUnlink);
  handleProcessOutput(child, charset, callback, realTime, cleanup, hooks);
  return child;
}

function startScript(code, options, callback, streaming, hooks) {
  const host = typeof window !== "undefined" ? window.utools : global.utools;
  const isWin = host?.isWindows ? host.isWindows() : process.platform === "win32";
  const opts = options && typeof options === "object" ? { ...options } : {};
  const {
    language = isWin ? "cmd" : "shell",
    args = [],
    runInTerminal,
    runContext,
    signal,
  } = opts;
  if (runContext?.isAborted) throw runContext.signal.reason;
  if (signal?.aborted) throw signal.reason;

  const scriptCode =
    opts.scriptCode ||
    (["cmd", "powershell"].includes(language) ? "gbk" : "utf-8");
  const outputCode = opts.outputCode || (isWin ? "gbk" : "utf-8");
  const runInTerminalOptions = runInTerminal === true ? {} : runInTerminal;
  const unescapeAndQuote = (str) => `"${String(str).replace(/\\"/g, '"')}"`;

  if (!programs[language]) {
    throw new Error(`不支持的语言: ${language}`);
  }
  if (!Array.isArray(args)) {
    throw new TypeError(`args 应为 Array, 而非 ${typeof args}`);
  }
  // POSIX shell 在双引号内仍会展开变量和命令替换。参数按原文传给脚本。
  const quote = isWin
    ? unescapeAndQuote
    : (value) => "'" + String(value).replace(/'/g, "'\\''") + "'";
  const argsStr = args.map(quote).join(" ");

  if (streaming && (runInTerminal || !programs[language].ext)) {
    throw new Error("spawn 需要可直接运行的脚本语言，不支持外部终端");
  }
  const child = runCodeFile(
    code,
    {
      ...programs[language],
      ...localEnvironment(host),
      charset: { scriptCode, outputCode },
      scptarg: argsStr,
    },
    runInTerminalOptions,
    callback,
    streaming,
    {
      ...hooks,
      runContext,
      processGroup: streaming || runContext?.trigger === "widget",
    }
  );
  if (signal?.addEventListener) {
    const abort = () => child.terminate();
    signal.addEventListener("abort", abort, { once: true });
    child.once("close", () => signal.removeEventListener("abort", abort));
    if (signal.aborted) abort();
  }
  return child;
}

function runCode(code, options = {}) {
  return new Promise((resolve, reject) => {
    const { signal, runContext } = options || {};
    let stdoutBuf = "";
    let stderrBuf = "";
    let settled = false;
    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };

    startScript(
      code,
      options,
      (result, err) => {
        if (result) stdoutBuf = result;
        if (err) stderrBuf = err;
      },
      false,
      {
        onError: (err) => settle(reject, err?.message || String(err)),
        onExit: (exitCode) => {
          if (runContext?.isAborted) return settle(reject, runContext.signal.reason);
          if (signal?.aborted) return settle(reject, signal.reason);
          if (stderrBuf) return settle(reject, stderrBuf);
          if (exitCode !== null && exitCode !== 0) {
            return settle(reject, `退出码 ${exitCode}`);
          }
          settle(resolve, stdoutBuf);
        },
      }
    );
  });
}

// 按数据块回调，不缓存整个输出。只向页面暴露该任务的控制句柄。
function spawn(code, options = {}) {
  const { runContext, onData, onError, onExit } = options;
  let resolveExit;
  const exited = new Promise((resolve) => { resolveExit = resolve; });
  const report = (err) => {
    if (runContext?.isAborted) return;
    if (runContext) runContext.recordError(err);
    else console.error(err);
  };
  const emit = (fn, ...args) => {
    if (runContext?.isAborted || typeof fn !== "function") return;
    try {
      const result = fn(...args);
      if (result?.then) Promise.resolve(result).catch(report);
    } catch (err) {
      report(err);
    }
  };
  const child = startScript(
    code, options,
    (stdout, stderr) => {
      if (stdout) emit(onData, stdout);
      if (stderr) {
        if (!onError && runContext?.trigger === "widget")
          runContext.appendLog({ level: "error", stream: "stderr", text: stderr });
        else emit(onError, stderr);
      }
    },
    true,
    {
      onExit(code, signal) {
        resolveExit({ code, signal });
        emit(onExit, code, signal);
      },
    }
  );
  runContext?.trackPromise(exited);
  return {
    pid: child.pid,
    exited,
    kill() {
      child.terminate();
      return exited;
    },
  };
}

module.exports = {
  ensureShellPath,
  runCodeFile,
  runCode,
  spawn,
};
