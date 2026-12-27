import { utoolsFull } from "./utools";

export function supportsPlatform({ platform }) {
  return !platform?.length || platform.includes(window.processPlatform);
}

export function canLaunch(features, enabled) {
  return enabled && supportsPlatform(features) && features.cmds?.[0]?.type !== "window";
}

function available(state, code) {
  const features = state.allQuickCommands[code]?.features;
  return features && canLaunch(features, state.activatedQuickCommandFeatureCodes.includes(code));
}

export function openDock(root, commands) {
  const manager = root.commandManager;
  const items = commands.map(c => c.features.code)
    .filter(code => available(manager.state, code))
    .map(code => {
      const { explain, icon } = manager.state.allQuickCommands[code].features;
      return { code, name: explain, icon };
    });
  if (!items.length) return utoolsFull.showNotification("当前列表没有可运行的命令");
  window.openCommandDock(items, async code => {
    if (root.$route.name === "loading") {
      await root.$router.push("/configuration");
      await root.$nextTick();
    }
    const page = root.$refs.view;
    if (root.$route.name !== "configuration" || page?.isEditorShow || !page?.runCommand) {
      return utoolsFull.showNotification("请先返回快捷命令主页");
    }
    manager.getActivatedFeatures();
    if (!available(manager.state, code)) {
      return utoolsFull.showNotification("命令已不可用，请重新打开悬浮栏");
    }
    utoolsFull.showMainWindow();
    page.runCommand(code);
  });
}
