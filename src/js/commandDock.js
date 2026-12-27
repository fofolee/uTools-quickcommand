import { validSetting, trialMinutes } from "../../plugin/lib/dock/settings";
import { fileDialogFor, redirectInput, manualRule } from "./manualEntry";
import { utoolsFull } from "./utools";

export function supportsPlatform({ platform }) {
  return !platform?.length || platform.includes(window.processPlatform);
}

export function canLaunch(features, enabled) {
  return enabled && supportsPlatform(features) &&
    (features.cmds?.[0]?.type !== "window" || typeof manualRule(features, true) === "string");
}

function available(state, code) {
  const features = state.allQuickCommands[code]?.features;
  return features && canLaunch(features, state.activatedQuickCommandFeatureCodes.includes(code));
}

export function togglePin(root, code) {
  const dock = root.nativeProfile.dock;
  if (dock.codes.includes(code)) {
    dock.codes = dock.codes.filter((id) => id !== code);
  } else if (available(root.commandManager.state, code)) {
    dock.codes.push(code);
  } else return;
  root.saveProfile();
}

export function autoStartDock(root) {
  if (!root.nativeProfile.dock.autoStart) return;
  // 单独购买的插件会员需要等首次权益查询完成。
  if (!root.isVIP && root.membership.status === "loading") {
    const stop = root.$watch(() => root.membership.status, () => {
      stop();
      autoStartDock(root);
    });
    return;
  }
  if (!root.isVIP || root.dockWindow) return;
  root.commandManager.getAllQuickCommands();
  root.commandManager.getActivatedFeatures();
  openDock(root);
}

function openDock(root) {
  if (root.dockWindow) return;
  try {
    root.dockWindow = createDockWindow(root);
  } catch (error) {
    utoolsFull.showNotification("悬浮栏打开失败，" + error.message);
  }
}

function changeDockSetting(root, key, value) {
  if (!validSetting(key, value)) return;
  if (key === "autoStart" && !root.isVIP) return;
  if (key === "enabled") {
    if (value) openDock(root);
    else root.dockWindow?.close();
    return;
  }
  root.nativeProfile.dock[key] = value;
  root.saveProfile();
}

export function createDockModel(root) {
  const manager = root.commandManager;
  const state = manager.state;
  const dock = root.nativeProfile.dock;
  const items = () => {
    const enabled = new Set(state.activatedQuickCommandFeatureCodes);
    return dock.codes
      .filter((code) => state.allQuickCommands[code])
      .map((code) => {
        const { features } = state.allQuickCommands[code];
        return {
          code,
          name: features.explain,
          icon: features.icon,
          fileDialog: fileDialogFor(manualRule(features, true)),
          disabled: !canLaunch(features, enabled.has(code)),
        };
      });
  };
  const snapshot = () => ({
    items: items(),
    matchApps: dock.matchApps ?? true,
    vertical: dock.vertical,
    size: dock.size,
    labels: dock.labels,
    autoHide: dock.autoHide,
    autoStart: root.isVIP && !!dock.autoStart,
    enabled: true,
    trialMinutes: root.isVIP ? 0 : trialMinutes,
    dark: root.$q.dark.isActive,
  });
  const catalog = () => {
    const enabled = new Set(state.activatedQuickCommandFeatureCodes);
    return Object.values(state.allQuickCommands)
      .filter(({ features }) => canLaunch(features, enabled.has(features.code)))
      .map(({ features: { code, explain, icon } }) => ({ code, name: explain, icon }));
  };
  const change = (action, value) => {
    if (action === "pin") return togglePin(root, value);
    if (action === "move") {
      const from = dock.codes.indexOf(value?.from);
      const to = dock.codes.indexOf(value?.to);
      if (from < 0 || to < 0 || from === to) return;
      const [code] = dock.codes.splice(from, 1);
      dock.codes.splice(to, 0, code);
    } else return changeDockSetting(root, action, value);
    root.saveProfile();
  };
  return { snapshot, catalog, change };
}

function createDockWindow(root) {
  const { snapshot, catalog, change } = createDockModel(root);
  const manager = root.commandManager;
  const state = manager.state;
  const dock = root.nativeProfile.dock;
  const read = () => {
    const model = snapshot();
    const candidates = [];
    if (model.matchApps) {
      for (const code of state.activatedQuickCommandFeatureCodes) {
        const features = state.allQuickCommands[code]?.features;
        if (!features || !supportsPlatform(features)) continue;
        const rules = features.cmds.filter(rule => rule.type === "window").map(rule => rule.match);
        if (rules.length) candidates.push({ code, rules, name: features.explain, icon: features.icon });
      }
    }
    return { ...model, candidates };
  };
  const activate = async (action, code, paths, foreground) => {
    const command = state.allQuickCommands[code];
    if ((!foreground && !dock.codes.includes(code)) || !command) return;
    const canNavigate = () =>
      ["loading", "configuration", "command"].includes(root.$route.name) &&
      !root.$refs.view?.isEditorShow;
    if (!canNavigate()) return utoolsFull.showNotification("请先退出当前编辑界面");
    if (action !== "run") {
      if (!(await root.dockEntry.resume())) return;
      await root.$router.push("/configuration");
      await root.$nextTick();
      if (!root.dockEntry.isActive() || !canNavigate()) return;
      utoolsFull.showMainWindow();
      root.$refs.view?.commandChanged?.({ type: action, data: code });
      return;
    }

    manager.getActivatedFeatures();
    if (foreground) {
      // redirect 无法传入 window 类型，唤醒后复用原本的命令入口。
      if (!(await root.dockEntry.resume()) || !canNavigate()) return;
      if (!state.activatedQuickCommandFeatureCodes.includes(code) ||
          !state.allQuickCommands[code] || !root.dockWindow) return;
      utoolsFull.showMainWindow();
      return root.enterPlugin({ code, type: "window", payload: foreground, from: "redirect" });
    }
    if (!available(state, code)) return utoolsFull.showNotification("该命令已不可用");
    const rule = manualRule(command.features, true);
    if (typeof rule === "string") return root.dockEntry.redirect(rule);

    const payload = await redirectInput(rule, paths);
    if (payload == null || !root.dockWindow || !canNavigate()) return;
    if (!dock.codes.includes(code) || !available(state, code))
      return utoolsFull.showNotification("该命令已不可用");
    return root.dockEntry.redirect(rule.label, payload);
  };
  function pruneDeleted({ items }) {
    if (items.length === dock.codes.length) return;
    dock.codes = items.map((item) => item.code);
    root.saveProfile();
  }
  const initial = read();
  pruneDeleted(initial);
  return window.openCommandDock(initial, {
    activate: (...args) =>
      activate(...args).catch((error) => utoolsFull.showNotification(error.message)),
    change,
    catalog,
    subscribe(update) {
      const stop = root.$watch(read, (next) => {
        pruneDeleted(next);
        update(next);
      });
      return () => {
        stop();
        root.dockWindow = null;
        root.dockEntry.cancel();
      };
    },
  });
}
