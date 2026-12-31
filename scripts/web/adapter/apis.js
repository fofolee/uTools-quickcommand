import { hostAgentRound } from "./native";
import { browserAgentFiles } from "./agentFiles";
import { clipboardContent } from "../../../plugin/lib/quickcommand/clipboard";
import { installFiles } from "./files";
import DOMPurify from "dompurify";
import pinyinMatch from "pinyin-match";
import { marked } from "marked";
import pluginInfo from "../../../plugin/plugin.json";
import path from "path";
import data from "../../../plugin/lib/quickcomposer/data";
import math from "../../../plugin/lib/quickcomposer/math";
import coding from "../../../plugin/lib/quickcomposer/coding";
import url from "../../../plugin/lib/quickcomposer/network/url";
import systemPath from "../../../plugin/lib/quickcomposer/system/path";
import file from "../../../plugin/lib/quickcomposer/file/operation";
import speech from "../../../plugin/lib/quickcomposer/audio/speech";
import record from "../../../plugin/lib/quickcomposer/audio/record";
import { createUserData } from "../../../plugin/lib/quickcommand/userData";
export function installApis(api, preload) {
  const quickcommand = {
    enterData: { type: "text", payload: "" },
    userData: createUserData(api),
    asyncSleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    markdownParse: (text) => marked.parse(String(text)),
    htmlParse: (text) => new DOMParser().parseFromString(text, "text/html"),
    readClipboard: () => navigator.clipboard.readText(),
    async readClipboardContent() {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const mime = item.types.find((t) => t.startsWith("image/"));
        if (mime) {
          const blob = await item.getType(mime);
          const data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
          return clipboardContent(
            [],
            () => data,
            () => ""
          );
        }
      }
      const text = await navigator.clipboard.readText();
      return clipboardContent(
        [],
        () => text,
        () => text
      );
    },
    writeClipboard: api.copyText,
    wakeUtools: api.showMainWindow,
  };
  const { getModels, chat, chatAgent } = require("../../../plugin/lib/ai");
  const config = (c) =>
    window.lodashM.isEmpty(c)
      ? api.dbStorage.getItem("cfg_aiConfigs")?.[0] || {}
      : c;
  quickcommand.askAI = (content, c, options) =>
    chat(content, c, options, () => api.dbStorage.getItem("cfg_aiConfigs") || []);
  Object.assign(window, {
    qcAgentFiles: browserAgentFiles(),
    getModelsFromAiApi: getModels,
    askAIAgent: (content, c, options) => chatAgent(content, config(c), {
      ...options,
      requestAgentRound: hostAgentRound(preload?.webNative),
    }),
    quickcommand,
    quickcomposer: {
      data,
      math,
      coding,
      network: { url },
      system: { path: systemPath },
      file,
      audio: { speech, ...record },
    },
    DOMPurify,
    pinyinMatch,
    pluginInfo: () => pluginInfo,
    ...(!preload?.getUtoolsPlugins && { getUtoolsPlugins: () => ({}) }),
    multiProcessDetection: () => false,
    isAppVersion4: () => true,
    getuToolsLite: require("../../../plugin/lib/host/utoolsLite"),
    joinPath: path.join,
    hexEncode: (s) => Buffer.from(s).toString("hex"),
    hexDecode: (s) => Buffer.from(s, "hex").toString(),
    base64Decode: (s) => Buffer.from(s, "base64").toString(),
    removeHtmlTags: (s) => quickcommand.htmlParse(s).body.textContent,
    htmlEncode: (s) => {
      const el = document.createElement("span");
      el.textContent = s;
      return el.innerHTML;
    },
  });
  window.qcMcp = require("../../../plugin/lib/mcp").internal;
  if (!preload?.getFileInfo) return installFiles(api, quickcommand);
}
