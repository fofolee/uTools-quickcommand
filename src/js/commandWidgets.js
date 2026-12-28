import { isWidgetCommand } from "./commandRules";
import { openCommandInMain } from "./dockEntry";
import { utoolsFull } from "./utools";

export function bindDesktopWidgetHooks(root) {
  window.desktopWidgets?.setHooks({
    onEdit: (code) => {
      if (!root.commandManager.state.allQuickCommands[code]) return;
      openCommandInMain(root, "edit", code, utoolsFull).catch((error) =>
        utoolsFull.showNotification(error.message)
      );
    },
    onLocate: (code) => {
      if (!root.commandManager.state.allQuickCommands[code]) return;
      openCommandInMain(root, "locate", code, utoolsFull).catch((error) =>
        utoolsFull.showNotification(error.message)
      );
    },
    onDisable: (code) => {
      root.commandManager.disableCommand(code);
    },
    onToggleTop: (code, alwaysOnTop) => {
      root.commandManager.updateWidgetAlwaysOnTop(code, alwaysOnTop);
    },
    onLog: (meta, entry) => {
      if (meta?.preview) return;
      window.qcRunManager?.recordExternalLog(meta, entry);
    },
  });
}

export function syncDesktopWidgets(root) {
  root.commandManager.syncWidgets();
}

export function autoStartWidgets(root) {
  if (!Object.keys(root.commandManager.state.allQuickCommands).length) {
    root.commandManager.getAllQuickCommands();
  }
  root.commandManager.getActivatedFeatures();
  syncDesktopWidgets(root);
}

export function previewDesktopWidget(command) {
  if (!isWidgetCommand(command)) return;
  window.desktopWidgets?.open(command, { preview: true, focus: true });
}

export function closePreviewWidget() {
  window.desktopWidgets?.closePreview();
}

export function focusDesktopWidget(command, isActivated = true) {
  if (!isWidgetCommand(command)) return;
  if (isActivated) {
    window.desktopWidgets?.open(command, { preview: false, focus: true });
  } else {
    previewDesktopWidget(command);
  }
}

export function syncWidgetDarkMode(isDark) {
  window.desktopWidgets?.setDark(!!isDark);
}
