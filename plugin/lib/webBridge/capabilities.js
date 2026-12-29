// Private host handles stay in preload. Only return command documents, never
// API settings, history, user data or arbitrary db prefixes.
function commands(utools) {
  const docs = utools.db
    .allDocs("qc_")
    .filter(
      ({ _id, data }) =>
        data?.features?.code &&
        _id === "qc_" + data.features.code &&
        !!data.program
    )
    .map(({ _id, _rev, data }) => ({ _id, _rev, data }));
  return { docs, enabled: utools.getFeatures().map((f) => f.code) };
}
function capabilities({ utools }) {
  const methods = [
    ["commands.snapshot", () => commands(utools)],
    [
      "account.snapshot",
      () => {
        const user = utools.getUser?.();
        if (!user) return null;
        const { nickname, avatar, type } = user;
        return { nickname, avatar, type };
      },
    ],
    [
      "account.products",
      async () =>
        (await utools.fetchUserPayments?.())?.map(({ goods_id }) => ({
          goods_id,
        })),
    ],
    [
      "system.snapshot",
      () => {
        const os = require("os");
        return {
          arch: os.arch(),
          type: os.type(),
          release: os.release(),
          cpus: os.cpus().map(({ model, speed }) => ({ model, speed })),
          totalmem: os.totalmem(),
          freemem: os.freemem(),
          uptime: os.uptime(),
          endianness: os.endianness(),
        };
      },
    ],
    [
      "displays.snapshot",
      () => ({
        primary: utools.getPrimaryDisplay(),
        all: utools.getAllDisplays(),
      }),
    ],
  ];
  for (const name of [
    "getAppName",
    "getWindowType",
    "getPrimaryDisplay",
    "getAllDisplays",
    "isMacOS",
    "isWindows",
    "isLinux",
    "getCursorScreenPoint",
    "allAiModels",
  ]) {
    if (typeof utools[name] === "function")
      methods.push(["utools." + name, () => utools[name]()]);
  }
  return methods;
}
module.exports = capabilities;
