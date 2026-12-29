const getuToolsLite = () => {
  var utoolsLite = Object.assign({}, window.lodashM.cloneDeep(utools));
  return filterLite(utoolsLite);
};

// The Web adapter filters descriptors to preserve remote handles and getters.
function filterLite(utoolsLite) {
  const dbBlackList = [
    "db",
    "dbStorage",
    "dbCryptoStorage",
    "removeFeature",
    "setFeature",
    "onDbPull",
  ];
  const payBlackList = [
    "fetchUserServerTemporaryToken",
    "isPurchasedUser",
    "openPurchase",
    "getUserServerTemporaryToken",
    "openPayment",
    "fetchUserPayments",
  ];
  const etcBlackList = [
    "onPluginEnter",
    "onPluginOut",
    "onMainPush",
    "createBrowserWindow",
    "team",
  ];
  window.lodashM
    .concat(dbBlackList, payBlackList, etcBlackList)
    .forEach((item) => {
      delete utoolsLite[item];
    });
  Object.freeze(utoolsLite);
  return utoolsLite;
}

module.exports = getuToolsLite;
module.exports.filterLite = filterLite;
