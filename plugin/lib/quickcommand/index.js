const child_process = require("child_process");
const iconv = require("iconv-lite");
const { chat, chatAgent, getModels } = require("../ai");
const { dbStorage } = utools;

window.getModelsFromAiApi = getModels;
window.askAIAgent = async function (content, apiConfig, options) {
  if (window.lodashM.isEmpty(apiConfig)) {
    apiConfig = dbStorage.getItem("cfg_aiConfigs")?.[0] || {};
  }
  return await chatAgent(content, apiConfig, options);
};

// python -c
window.runPythonCommand = (py) => {
  try {
    let result = child_process.execFileSync("python", ["-c", py], {
      windowsHide: true,
      encoding: "buffer",
    });
    return iconv
      .decode(result, window.utools.isWindows() ? "gbk" : "utf8")
      .trim();
  } catch (e) {
    alert(e);
    return "";
  }
};

module.exports = {
  ...require("./core"),
  askAI: async function (content, apiConfig, options) {
    return chat(
      content,
      apiConfig,
      options,
      () => dbStorage.getItem("cfg_aiConfigs") || []
    );
  },
};
