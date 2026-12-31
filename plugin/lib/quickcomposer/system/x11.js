const path = require("path");

function command(target) {
  if (
    process.platform !== "linux" ||
    process.env.XDG_SESSION_TYPE === "wayland" ||
    process.env.WAYLAND_DISPLAY ||
    !process.env.DISPLAY
  )
    throw Error("此操作需要 Linux X11 会话");
  return [
    "python3",
    [path.join(__dirname, "x11.py"), target ? JSON.stringify(target) : ""],
  ];
}

async function focusX11Window(app, windowId) {
  if (!app || !/^[1-9]\d*$/.test(windowId))
    throw Error("请填写应用类名和有效的窗口 ID");
  const [file, args] = command({ app, windowId });
  await require("util").promisify(require("child_process").execFile)(
    file,
    args,
    { timeout: 6000 }
  );
}
module.exports = { command, focusX11Window };
