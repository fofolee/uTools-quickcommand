const { execFile } = require("child_process");
const execute = require("util").promisify(execFile);

async function check() {
  const platform = process.platform;
  if (platform === "darwin")
    return { platform, ...(await require("../swift").inspect()) };
  if (platform === "win32")
    return { platform, ...require("../csharp").inspect() };
  return { platform };
}

async function openSettings(key) {
  if (process.platform === "win32" && key === "framework") {
    const exe = require("path").join(
      process.env.WINDIR,
      "System32",
      "OptionalFeatures.exe"
    );
    const child = require("child_process").spawn(exe, [], { stdio: "ignore" });
    await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
    return;
  }
  const panes = {
    accessibility: "Privacy_Accessibility",
    input: "Privacy_ListenEvent",
    screen: "Privacy_ScreenCapture",
  };
  if (process.platform !== "darwin" || !Object.hasOwn(panes, key))
    throw Error("不支持的系统设置");
  await execute("/usr/bin/open", [
    "x-apple.systempreferences:com.apple.preference.security?" + panes[key],
  ]);
}
async function prepare(feature) {
  if (process.platform === "win32")
    await require("../csharp").getCsharpFeatureExe(feature);
  if (process.platform === "darwin") await require("../swift").executable();
}
module.exports = { check, openSettings, prepare };
