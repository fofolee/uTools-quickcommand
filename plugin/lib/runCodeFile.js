const fs = require("fs");
const child_process = require("child_process");
const iconv = require("iconv-lite");
const createTerminalCommand = require("./createTerminalCommand");
const { getQuickcommandTempFile } = require("./getQuickcommandFile");
const programs = require("./programs");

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

const handleProcessOutput = (child, charset, callback, realTime, cleanup) => {
  const chunks = [];
  const errChunks = [];
  let finished = false;
  const finish = (stdout, stderr) => {
    if (finished) return;
    finished = true;
    cleanup?.();
    callback(stdout, stderr);
  };
  const decodeBuffer = (buffers) => {
    if (!buffers.length) return "";
    const merged = Buffer.concat(buffers);
    return charset.outputCode
      ? iconv.decode(merged, charset.outputCode)
      : merged.toString("utf8");
  };

  child.stdout.on("data", (chunk) => {
    if (realTime) {
      const decodedChunk = charset.outputCode
        ? iconv.decode(chunk, charset.outputCode)
        : chunk;
      callback(decodedChunk.toString(), null);
    } else {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
  });

  child.stderr.on("data", (errChunk) => {
    if (realTime) {
      const decodedChunk = charset.outputCode
        ? iconv.decode(errChunk, charset.outputCode)
        : errChunk;
      callback(null, decodedChunk.toString());
    } else {
      errChunks.push(
        Buffer.isBuffer(errChunk) ? errChunk : Buffer.from(errChunk)
      );
    }
  });

  child.on("error", (err) => {
    if (realTime) {
      cleanup?.();
      callback(null, err?.message || String(err));
    } else {
      finish(decodeBuffer(chunks), err?.message || String(err));
    }
  });

  child.on("close", () => {
    if (realTime) {
      cleanup?.();
    } else {
      finish(decodeBuffer(chunks), decodeBuffer(errChunks));
    }
  });
};

function runCodeFile(cmd, option, terminalOptions, callback, realTime = true) {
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

  console.log("Running: " + cmdline);
  const cleanup = terminalOptions
    ? null
    : () => tempFiles.forEach(safeUnlink);
  handleProcessOutput(child, charset, callback, realTime, cleanup);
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
    } = opts;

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

    runCodeFile(
      code,
      {
        ...programs[language],
        charset: { scriptCode, outputCode },
        scptarg: argsStr,
      },
      runInTerminalOptions,
      (result, err) => (err ? reject(err) : resolve(result)),
      false
    );
  });
}

module.exports = {
  ensureShellPath,
  runCodeFile,
  runCode,
};
