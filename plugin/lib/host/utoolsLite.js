// 命令、HTML、桌面组件和 Web 调试共用。宿主内部功能在精简前获取自己的依赖。
const reserved = new Set([
  "db",
  "dbStorage",
  "dbCryptoStorage",
  "onDbPull",
  "getPluginLocalDataPath",
  "getPluginTempPath",
  "localEncrypt",
  "localDecrypt",
  "getUser",
  "team",
  "fetchUserServerTemporaryToken",
  "getUserServerTemporaryToken",
  "isPurchasedUser",
  "openPurchase",
  "openPayment",
  "fetchUserPayments",
  "getFeatures",
  "setFeature",
  "removeFeature",
  "requestSchedule",
  "getSchedules",
  "removeSchedule",
  "onScheduleTrigger",
  "onPluginReady",
  "onPluginEnter",
  "onPluginOut",
  "onPluginDetach",
  "onMainPush",
  "createBrowserWindow",
  "sendToParent",
  "registerTool",
]);

// Web 代理只过滤描述符。先过滤再读取，避免触发已屏蔽属性的 getter。
function filterLite(source) {
  return Object.freeze(
    Object.fromEntries(
      Object.keys(source)
        .filter((key) => !reserved.has(key))
        .map((key) => [key, source[key]])
    )
  );
}
module.exports = () =>
  Object.freeze(window.lodashM.cloneDeep(filterLite(utools)));
module.exports.filterLite = filterLite;
