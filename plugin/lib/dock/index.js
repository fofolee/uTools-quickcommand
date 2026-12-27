const { ipcRenderer } = require("electron");

let active;
ipcRenderer.on("qc-dock-run", (event, code) => {
  if (!active || active.win.isDestroyed()) return;
  if (event.senderId !== active.win.webContents.id || !active.codes.has(code)) return;
  active.run(code);
});

module.exports = function openCommandDock(items, run) {
  if (active && !active.win.isDestroyed()) active.win.destroy();
  active = null;
  const win = utools.createBrowserWindow("lib/dock/index.html", {
    title: "快捷命令悬浮栏",
    width: Math.min(items.length, 7) * 82 + 68,
    height: 86,
    frame: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: { preload: "lib/dock/preload.js" },
  }, () => {
    if (active?.win !== win || win.isDestroyed()) return;
    ipcRenderer.sendTo(win.webContents.id, "qc-dock-init", {
      items, dark: utools.isDarkColors(),
    });
    win.show();
  });
  active = { win, codes: new Set(items.map(item => item.code)), run };
};
