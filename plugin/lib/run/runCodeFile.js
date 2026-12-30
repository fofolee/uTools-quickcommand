const { localEnvironment } = require("./environment");
const fs = require("fs");
const child_process = require("child_process");
const iconv = require("iconv-lite");
const createTerminalCommand = require("./createTerminalCommand");
const { getQuickcommandTempFile } = require("../files/paths");
const programs = require("./programs");
const { killProcessTree } = require("./processKill");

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
    runContext.trackPid(child.pid);
  }

  child.stdout?.on("data", (chunk) => {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (realTime) {
      const text = stdoutDecoder.write(buf);
      if (text) {
        runContext?.appendLog({ level: "log", stream: "stdout", text });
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
        runContext?.appendLog({ level: "error", stream: "stderr", text });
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
        runContext?.appendLog({ level: "log", stream: "stdout", text: tailOut });
        callback?.(tailOut, null);
      }
      if (tailErr) {
        runContext?.appendLog({ level: "error", stream: "stderr", text: tailErr });
        callback?.(null, tailErr);
      }
      cleanup?.();
    } else {
      const stdout = decodeBuffer(chunks);
      const stderr = decodeBuffer(errChunks);
      if (stdout) {
        runContext?.appendLog({ level: "log", stream: "stdout", text: stdout });
      }
      if (stderr) {
        runContext?.appendLog({ level: "error", stream: "stderr", text: stderr });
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

  const child = child_process.spawn(cmdline, {
    encoding: "buffer",
    shell: true,
    env: processEnv,
  });

  child.terminate = (opts) => killProcessTree(child.pid, opts);

  console.log("Running: " + bin);
  const cleanup = terminalOptions
    ? null
    : () => tempFiles.forEach(safeUnlink);
  handleProcessOutput(child, charset, callback, realTime, cleanup, hooks);
  return child;
}

function runCode(code, options = {}) {
  return new Promise((resolve, reject) => {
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
    if (signal?.aborted) return reject(signal.reason);

    const scriptCode =
      opts.scriptCode ||
      (["cmd", "powershell"].includes(language) ? "gbk" : "utf-8");
    const outputCode = opts.outputCode || (isWin ? "gbk" : "utf-8");
    const runInTerminalOptions = runInTerminal === true ? {} : runInTerminal;
    const unescapeAndQuote = (str) => `"${String(str).replace(/\\"/g, '"')}"`;

    if (!programs[language]) {
      return reject(new Error(`不支持的语言: ${language}`));
    }
    if (!Array.isArray(args)) {
      return reject(new TypeError(`args 应为 Array, 而非 ${typeof args}`));
    }
    const argsStr = args.map(unescapeAndQuote).join(" ");

    let stdoutBuf = "";
    let stderrBuf = "";
    let settled = false;
    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };

    const child = runCodeFile(
      code,
      {
        ...programs[language],
        ...localEnvironment(host),
        charset: { scriptCode, outputCode },
        scptarg: argsStr,
      },
      runInTerminalOptions,
      (result, err) => {
        if (result) stdoutBuf = result;
        if (err) stderrBuf = err;
      },
      false,
      {
        runContext,
        ownsContext: false,
        onError: (err) => settle(reject, err?.message || String(err)),
        onExit: (exitCode) => {
          if (signal?.aborted) return settle(reject, signal.reason);
          if (stderrBuf) return settle(reject, stderrBuf);
          if (exitCode !== null && exitCode !== 0) {
            return settle(reject, `退出码 ${exitCode}`);
          }
          settle(resolve, stdoutBuf);
        },
      }
    );

    // HTML 页面可以单独停止一次调用，保留页面以便再次运行。
    if (signal?.addEventListener) {
      const abort = () => {
        if (child.exitCode === null && child.signalCode === null) child.terminate();
      };
      signal.addEventListener("abort", abort, { once: true });
      child.once("close", () => signal.removeEventListener("abort", abort));
      if (signal.aborted) abort();
    }
  });
}

module.exports = {
  ensureShellPath,
  runCodeFile,
  runCode,
};
