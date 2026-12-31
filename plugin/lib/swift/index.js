const fs = require("fs");
const path = require("path");
const { createHash } = require("crypto");
const { promisify } = require("util");
const execute = promisify(require("child_process").execFile);
const { getQuickcommandDataDir } = require("../files/paths");
const install =
  "Mac 自动化需要 Xcode Command Line Tools。请打开「终端」，运行 xcode-select --install，在弹窗中点击「安装」，完成后重试。";
const { cachedExecutable, isBuilt } = require("../files/nativeCache");

function artifact() {
  if (process.platform !== "darwin") throw Error("此操作仅支持 macOS");
  const sources = fs
    .readdirSync(__dirname)
    .filter((name) => name.endsWith(".swift"))
    .sort();
  const hash = createHash("sha256").update(process.arch);
  for (const name of sources)
    hash.update(name).update(fs.readFileSync(path.join(__dirname, name)));
  const dir = getQuickcommandDataDir("swift");
  const file = path.join(dir, "automation-" + hash.digest("hex").slice(0, 24));
  return { sources, dir, file };
}
async function toolchain() {
  const env = { ...process.env, PATH: "/usr/bin:/bin:/usr/sbin:/sbin" };
  try {
    const { stdout } = await execute("/usr/bin/xcode-select", ["-p"], { env });
    await fs.promises.access(stdout.trim(), fs.constants.R_OK);
    await execute("/usr/bin/xcrun", ["--find", "swiftc"], { env });
  } catch {
    throw Error(install);
  }
  return env;
}

async function inspect() {
  const { file } = artifact();
  const [cached, compiler] = await Promise.all([
    isBuilt(file),
    toolchain().then(
      () => true,
      () => false
    ),
  ]);
  // Before the first build, ask the system for the same three non-prompting
  // preflight checks without invoking swiftc or requesting permissions.
  let permissions = {};
  let permissionError;
  try {
    if (cached) permissions = await run(file, "permissions", {});
    else {
      const probe = `use framework "ApplicationServices"
use framework "CoreGraphics"
return {current application's AXIsProcessTrusted() as boolean, current application's CGPreflightListenEventAccess() as boolean, current application's CGPreflightScreenCaptureAccess() as boolean}`;
      const { stdout } = await execute("/usr/bin/osascript", ["-e", probe], {
        timeout: 5000,
      });
      const values = stdout.trim().split(/,\s*/);
      if (
        values.length !== 3 ||
        values.some((v) => !["true", "false"].includes(v))
      )
        throw Error("无法解析权限状态");
      const [accessibility, input, screen] = values.map((v) => v === "true");
      permissions = { accessibility, input, screen };
    }
  } catch (e) {
    permissionError = e.message;
  }
  return {
    compiler,
    features: { swift: { cached } },
    permissions,
    permissionError,
  };
}

async function executable() {
  const { file, sources } = artifact();
  return cachedExecutable(
    file,
    /^automation-[a-f0-9]{24}$/,
    async (tmp, timeout) => {
      const env = await toolchain();
      try {
        for (const name of sources)
          await fs.promises.copyFile(
            path.join(__dirname, name),
            path.join(tmp, name)
          );
        await execute(
          "/usr/bin/xcrun",
          [
            "swiftc",
            "-swift-version",
            "5",
            "-whole-module-optimization",
            "-Onone",
            "-num-threads",
            "8",
            ...sources,
            "-o",
            "automation",
          ],
          { cwd: tmp, env, timeout }
        );
        return path.join(tmp, "automation");
      } catch (e) {
        const reason = e.stderr || e.message;
        if (
          /invalid active developer path|unable to find utility|no developer tools|requires Xcode/i.test(
            reason
          )
        )
          throw Error(install);
        const failure = reason
          .split("\n")
          .filter((line) => line.includes("error:"))
          .join("\n");
        throw Error("Swift 编译失败：" + (failure || reason).slice(0, 1000));
      }
    }
  );
}
async function invoke(action, args = {}) {
  return run(await executable(), action, args);
}
async function run(exe, action, args) {
  const task = execute(exe, [action], {
    maxBuffer: 32 * 1024 * 1024,
    timeout: 65000,
  });
  task.child.stdin.on("error", () => {});
  task.child.stdin.end(JSON.stringify(args));
  try {
    return JSON.parse((await task).stdout);
  } catch (e) {
    throw Error(
      e.stderr?.trim() || (e.killed ? "Mac 自动化操作超时" : e.message)
    );
  }
}
function commands(group, names) {
  return Object.fromEntries(
    names
      .split(" ")
      .map((name) => [name, (...args) => invoke(group + "." + name, { args })])
  );
}
module.exports = { executable, invoke, commands, inspect };
