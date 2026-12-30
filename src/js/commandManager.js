import { deletionQueue } from "./commandDeletion";
import { shareCommand } from "./composer/core/passwords";
import { normalizeAICommand } from "./composer/core/askAI";
import {
  editableTriggers,
  getDefaultCommand,
  getFeatureCode,
  isWidgetCommand,
} from "./commandRules";
import {
  getEnabledWidgetCodes,
  setWidgetEnabled,
  clearEnabledWidgets,
  removeWidgetState,
} from "../../plugin/lib/widget/state";
import { finalizeCommand } from "./ai/editorCommandUtils";
import { reactive, nextTick } from "vue";
import quickcommandParser from "js/common/quickcommandParser.js";
import importAll from "js/common/importAll.js";
import { utoolsFull, dbManager } from "js/utools.js";

import { editorVersionStore } from "js/editorVersionStore.js";
import { aiConversationStore } from "js/aiConversationStore.js";

function localModelIds() {
  const configs = dbManager.getStorage("cfg_aiConfigs") || [];
  return new Set(
    configs.filter((c) => c.id != null && c.model).map((c) => String(c.id))
  );
}

// 默认命令
const defaultCommands = importAll(
  require.context("../json/", false, /\.json$/)
);

// 只在本地保留打开顺序，不修改命令或依赖运行日志。
const recentKey = "qc:recentEditors";
function loadRecentEditors() {
  try {
    const saved = dbManager.getStorage(recentKey);
    if (Array.isArray(saved)) return saved;
    const ids = JSON.parse(localStorage.getItem(recentKey));
    if (Array.isArray(ids)) dbManager.setStorage(recentKey, ids);
    if (Array.isArray(ids)) return ids;
  } catch {
    // 本地存储不可用时仍可在本次会话中使用。
  }
  return [];
}
function setRecentEditors(ids) {
  state.recentEditors = ids;
  try {
    dbManager.setStorage(recentKey, ids);
  } catch {
    // 存储空间不足不影响打开编辑器。
  }
}

// 响应式状态
const state = reactive({
  allQuickCommands: {},
  recentEditors: loadRecentEditors(),
  allQuickCommandTags: [],
  activatedQuickCommandFeatureCodes: [],
  activatedQuickPanels: [],
  currentTag: "",
  startOpen: false,
  // 保留上次标签便于返回，页面操作只使用当前可见的标签。
  get activePageTag() {
    return this.startOpen ? "" : this.currentTag;
  },
  commandSearchKeyword: "",
  currentCommand: {},
});

// 使用函数工厂模式，确保每个组件获取自己的状态副本
export function useCommandManager() {
  const syncWidgets = () => {
    window.desktopWidgets?.sync(
      state.allQuickCommands,
      getEnabledWidgetCodes(utoolsFull)
    );
  };
  // 获取已启用的命令
  const getActivatedFeatures = () => {
    let features = utoolsFull.getFeatures();
    let currentFts = [];
    let quickpanels = [];
    features.forEach((x) =>
      x.code.slice(0, 6) == "panel_"
        ? quickpanels.push(window.hexDecode(x.code.slice(6)))
        : currentFts.push(x)
    );
    const widgetCodes = getEnabledWidgetCodes(utoolsFull);
    state.activatedQuickCommandFeatureCodes = [
      ...new Set([...currentFts.map((f) => f.code), ...widgetCodes]),
    ];
    state.activatedQuickPanels = quickpanels;
  };
  // 清除所有命令
  const clearAllFeatures = () => {
    for (var feature of utoolsFull.getFeatures()) {
      if (feature.code.slice(0, 8) === "feature_") continue;
      utoolsFull.removeFeature(feature.code);
    }
    clearEnabledWidgets(utoolsFull);
    window.desktopWidgets?.closeAll();
    state.activatedQuickCommandFeatureCodes = [];
  };
  // 获取所有的命令
  const getAllQuickCommands = () => {
    state.allQuickCommands = window.lodashM.cloneDeep(defaultCommands);
    const ids = localModelIds();
    dbManager.getAll("qc_").forEach((x) => {
      if (x.data.features.code.includes("default_")) return;
      if (x.data.program === "quickcompose") x.data.program = "quickcomposer";
      normalizeAICommand(x.data, ids);
      state.allQuickCommands[x.data.features.code] = x.data;
    });
    getAllQuickCommandTags();
  };

  // 只更新最新文档的标签，避免保存命令时重新启用已停用的命令。
  function changeTag(source, target) {
    const docs = dbManager
      .getAll("qc_")
      .filter((doc) => doc.data?.tags?.includes(source));
    const changes = [];
    const panelCode = (tag) => "panel_" + window.hexEncode(tag);
    const panels = utoolsFull.getFeatures();
    const old = panels.find((f) => f.code === panelCode(source));
    const migrate =
      old && target && !panels.some((f) => f.code === panelCode(target));
    try {
      for (const doc of docs) {
        const tags = [
          ...new Set(
            doc.data.tags
              .map((t) => (t === source ? target : t))
              .filter(Boolean)
          ),
        ];
        const result = utoolsFull.db.put({
          ...doc,
          data: { ...doc.data, tags },
        });
        if (result?.error || result?.ok === false)
          throw Error("标签保存失败，请刷新后重试");
        changes.push(doc);
      }
      if (old) {
        utoolsFull.removeFeature(old.code);
        if (migrate)
          utoolsFull.setFeature({
            ...old,
            code: panelCode(target),
            explain: `进入${target}的面板视图`,
            cmds: old.cmds.map((c) => (c === source ? target : c)),
          });
      }
    } catch (e) {
      for (const doc of changes) dbManager.putDB(doc.data, doc._id);
      if (old) utoolsFull.setFeature(old);
      throw e;
    } finally {
      getAllQuickCommands();
      getActivatedFeatures();
    }
    if (state.currentTag === source) changeCurrentTag(target || "未分类");
  }

  // 获取所有标签
  const getAllQuickCommandTags = () => {
    state.allQuickCommandTags = window.lodashM
      .union(...Object.values(state.allQuickCommands).map((x) => x.tags))
      .concat(["未分类"])
      .filter((x) => x);
  };

  const rememberEditor = (code) => {
    if (!state.allQuickCommands[code] || state.recentEditors[0] === code)
      return;
    const others = state.recentEditors.filter(
      (id) => id !== code && state.allQuickCommands[id]
    );
    setRecentEditors([code, ...others]);
  };

  // 保存命令
  const saveCommand = (command, options = {}) => {
    const { showMessage = true } = options;
    try {
      const draft = command;
      command = finalizeCommand(draft, draft.features.code);
      if (command.flows) normalizeAICommand(command, localModelIds());
      draft.features.code = command.features.code;
    } catch (e) {
      showMessage && quickcommand.showMessageBox(e.toString(), "error");
      return false;
    }
    const code = command.features.code;
    const previous = state.allQuickCommands[code];
    state.allQuickCommands[code] = command;

    if (!state.activatedQuickCommandFeatureCodes.includes(code)) {
      state.activatedQuickCommandFeatureCodes.push(code);
    }

    utoolsFull.removeFeature(code);
    if (isWidgetCommand(command)) {
      setWidgetEnabled(code, true, utoolsFull);
      window.desktopWidgets?.closePreview();
    } else {
      if (isWidgetCommand(previous)) {
        removeWidgetState(code, utoolsFull);
        window.desktopWidgets?.close(code);
      }
      utoolsFull.setFeature(command.features);
    }

    if (!isDefaultCommand(code)) {
      dbManager.putDB(command, "qc_" + code);
    }

    if (isWidgetCommand(command)) {
      syncWidgets();
    }

    getAllQuickCommandTags();

    locateToCommand(command.tags, code);
    showMessage && quickcommand.showMessageBox("保存成功！");
    return code;
  };

  // 每批只复制一次。多条命令采用与全部导出相同的可导入格式。
  const enqueueRemoval = deletionQueue(async (entries) => {
    const current = (code, item) => state.allQuickCommands[code] === item;
    const items = [...entries].filter(([code, item]) => current(code, item));
    if (!items.length) return;
    const backup = items.length === 1
      ? shareCommand(items[0][1])
      : Object.fromEntries(items.map(([id, item]) => [id, shareCommand(item)]));
    const removed = new Set();
    try {
      if (utoolsFull.copyText(JSON.stringify(backup, null, 4)) === false)
        throw Error("无法备份到剪贴板，已取消删除");
      for (const [code, item] of items) {
        // uTools DB and feature calls are synchronous IPC. Let the host
        // process its events before issuing another group of requests.
        if (removed.size && removed.size % 3 === 0)
          await new Promise((resolve) => setTimeout(resolve, 0));
        if (!current(code, item)) continue;
        const result = dbManager.delDB("qc_" + code);
        if (result === false || result?.error || result?.ok === false)
          throw Error("删除命令失败，请刷新后重试");
        removed.add(code);
        delete state.allQuickCommands[code];
        utoolsFull.removeFeature(code);
        if (isWidgetCommand(item)) {
          window.desktopWidgets?.close(code);
          removeWidgetState(code, utoolsFull);
        }
        removeCommandFromHistory(code);
      }
    } catch (error) {
      quickcommand.showMessageBox(error.message, "error");
      return;
    } finally {
      if (removed.size) {
        state.activatedQuickCommandFeatureCodes =
          state.activatedQuickCommandFeatureCodes.filter((id) => !removed.has(id));
        if (state.recentEditors.some((id) => removed.has(id)))
          setRecentEditors(state.recentEditors.filter((id) => !removed.has(id)));
        getAllQuickCommandTags();
      }
    }
    quickcommand.showMessageBox(
      `已删除 ${removed.size} 条命令，备份已复制到剪贴板`,
      "success", 1000, "bottom-right"
    );
  });
  const removeCommand = (code) => {
    const item = state.allQuickCommands[code];
    if (item && !isDefaultCommand(code)) return enqueueRemoval(code, item);
  };

  // 从历史记录中删除命令
  const removeCommandFromHistory = (code) => {
    editorVersionStore.clearVersions(code);
    aiConversationStore.clearConversation(code);
    aiConversationStore.clearConversation("canvas:" + code);
  };

  // 启用命令
  const enableCommand = (code) => {
    const command = state.allQuickCommands[code];
    if (!command) return;
    utoolsFull.removeFeature(code);
    if (isWidgetCommand(command)) {
      setWidgetEnabled(code, true, utoolsFull);
      syncWidgets();
    } else {
      utoolsFull.setFeature(window.lodashM.cloneDeep(command.features));
    }
    if (!state.activatedQuickCommandFeatureCodes.includes(code)) {
      state.activatedQuickCommandFeatureCodes.push(code);
    }
  };

  // 禁用命令
  const disableCommand = (code) => {
    utoolsFull.removeFeature(code);
    setWidgetEnabled(code, false, utoolsFull);
    window.desktopWidgets?.close(code);
    state.activatedQuickCommandFeatureCodes =
      state.activatedQuickCommandFeatureCodes.filter((x) => x !== code);
  };

  // 同步桌面组件窗口的置顶状态到命令配置
  const updateWidgetAlwaysOnTop = (code, alwaysOnTop) => {
    const command = state.allQuickCommands[code];
    if (!command || !isWidgetCommand(command)) return;
    const next = {
      ...command,
      widget: { ...command.widget, alwaysOnTop: !!alwaysOnTop },
    };
    state.allQuickCommands[code] = next;
    if (!isDefaultCommand(code)) {
      dbManager.putDB(window.lodashM.cloneDeep(next), "qc_" + code);
    }
    if (
      state.currentCommand?.features?.code === code &&
      isWidgetCommand(state.currentCommand)
    ) {
      state.currentCommand.widget = {
        ...state.currentCommand.widget,
        alwaysOnTop: !!alwaysOnTop,
      };
    }
  };

  // 导入命令
  const importCommand = async (quickCommandInfo, options = {}) => {
    const { showMessage = true } = options;
    if (!quickCommandInfo) {
      showMessage && quickcommand.showMessageBox("导入未完成！", "warning");
      return false;
    }

    let parsedData = await quickcommandParser(quickCommandInfo);
    if (!parsedData) {
      showMessage && quickcommand.showMessageBox("格式错误", "error");
      return false;
    }

    let dataToPushed = {};
    if (parsedData.single) {
      const { code } = parsedData.qc.features;
      if (isDefaultCommand(code)) {
        showMessage &&
          quickcommand.showMessageBox("默认命令不能导入！", "error");
        return false;
      }
      dataToPushed[code] = parsedData.qc;
    } else {
      dataToPushed = parsedData.qc;
    }

    const ids = localModelIds();
    for (const code of Object.keys(dataToPushed)) {
      if (isDefaultCommand(code)) continue;
      dataToPushed[code] = shareCommand(dataToPushed[code]);
      normalizeAICommand(dataToPushed[code], ids);
      dbManager.putDB(dataToPushed[code], "qc_" + code);
    }

    Object.assign(state.allQuickCommands, dataToPushed);
    getAllQuickCommandTags();
    if (parsedData.single) {
      const { tags, features } = parsedData.qc;
      locateToCommand(tags, features.code);
      enableCommand(features.code);
    }
    showMessage && quickcommand.showMessageBox("导入成功！");
    return parsedData.qc;
  };

  // 开始页打开时分类栏没有选中项。
  const scrollToCurrentTag = () => {
    document
      .querySelector(".tag-bar .q-tab--active")
      ?.scrollIntoView({ behavior: "smooth" });
  };

  // 定位命令, 包含changeCurrentTag
  const locateToCommand = async (tags, code) => {
    state.startOpen = false;
    state.currentTag = tags?.[0] || "未分类";
    if (!code) return;
    await nextTick();
    scrollToCurrentTag();
    const card = document.getElementById(code)?.querySelector(".q-card");
    if (!card) return false;
    card.scrollIntoView({ block: "center", inline: "nearest" });
    card.setAttribute("data-located", "");
    setTimeout(() => card.removeAttribute("data-located"), 4000);
    return true;
  };

  // 创建命令副本
  const createCommandCopy = (code) => {
    const command = shareCommand(window.lodashM.cloneDeep(state.allQuickCommands[code]));
    command.features.code = getFeatureCode(
      command.features.cmds,
      isWidgetCommand(command)
    );
    command.features.cmds = editableTriggers(command);
    saveCommand(command, {
      showMessage: false,
    });
  };

  // 是否为默认命令
  const isDefaultCommand = (code) => {
    return code.slice(0, 8) === "default_";
  };

  // 导出所有命令
  const exportAllCommands = (saveAsFile = true) => {
    let options = {
      title: "选择保存位置",
      defaultPath: "quickCommand",
      filters: [{ name: "json", extensions: ["json"] }],
    };

    let commandsToExport = window.lodashM.cloneDeep(state.allQuickCommands);
    Object.keys(commandsToExport).forEach((code) => {
      if (isDefaultCommand(code)) delete commandsToExport[code];
      else commandsToExport[code] = shareCommand(commandsToExport[code]);
    });

    let stringifyCommands = JSON.stringify(commandsToExport);
    if (saveAsFile) {
      return window.saveFile(stringifyCommands, options);
    } else {
      utoolsFull.copyText(stringifyCommands);
      return true;
    }
  };

  // 清空所有命令
  const clearAllCommands = () => {
    exportAllCommands(false);
    dbManager.delAll("qc_");
    setRecentEditors([]);
    clearAllFeatures();
    getAllQuickCommands();
    state.currentTag = "默认";
  };

  // 修改并定位当前标签事件
  const changeCurrentTag = (tagName) => {
    state.currentTag = tagName;
    nextTick(scrollToCurrentTag);
  };

  const getFullComposerCommand = (command) => window.lodashM.cloneDeep(command);
  const getLitedComposerCommand = getFullComposerCommand;

  return {
    state,
    getAllQuickCommands,
    getAllQuickCommandTags,
    changeTag,
    rememberEditor,
    saveCommand,
    removeCommand,
    enableCommand,
    disableCommand,
    syncWidgets,
    updateWidgetAlwaysOnTop,
    importCommand,
    createCommandCopy,
    isDefaultCommand,
    exportAllCommands,
    getActivatedFeatures,
    clearAllFeatures,
    clearAllCommands,
    changeCurrentTag,
    locateToCommand,
    getDefaultCommand,
    getFullComposerCommand,
    getLitedComposerCommand,
  };
}
