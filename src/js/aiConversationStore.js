import { repairInputs } from "js/composer/core/legacy";
import { getUniqueId } from "js/common/uuid";
import { dbManager } from "js/utools.js";

const { loadScript, saveScript } = require("js/ai/scriptDraft");
const localAgent = require("js/ai/localAgent");
const PREFIX = "qca_";
const { storedHistory } = require("js/aiConversationUtils.js");
const localStore = () =>
  (typeof window !== "undefined" && window.qcConversationStore) || {
    get: dbManager.getDB,
    put: dbManager.putDB,
    del: dbManager.delDB,
  };
const getDocumentId = (sessionKey) =>
  `${PREFIX}${encodeURIComponent(sessionKey)}`;

function saveConversation(sessionKey, messages) {
  const sanitized = localAgent.archive(
    sessionKey,
    messages,
    storedHistory,
    getUniqueId
  );
  if (!sanitized.length) {
    deleteMessages(sessionKey);
    return;
  }
  const document = JSON.parse(
    JSON.stringify({
      schemaVersion: 1,
      updatedAt: Date.now(),
      messages: sanitized,
    })
  );
  try {
    return localStore().put(document, getDocumentId(sessionKey))?.ok !== false;
  } catch (error) {
    console.error("Failed to save AI conversation:", error);
    return false;
  }
}

function loadConversation(sessionKey) {
  const id = getDocumentId(sessionKey);
  const stored = localStore().get(id);
  if (Array.isArray(stored.messages))
    return localAgent.restore(sessionKey, stored.messages);

  const legacyKey = `ai_agent_history_${sessionKey}`;
  const legacy = localStorage.getItem(legacyKey);
  if (!legacy) return [];
  try {
    const messages = JSON.parse(legacy);
    if (saveConversation(sessionKey, messages))
      localStorage.removeItem(legacyKey);
    return messages;
  } catch (error) {
    console.error("Failed to migrate AI conversation:", error);
    return [];
  }
}

// 画布可能含请求头、脚本等敏感配置，快照只保留在本机，不写入同步对话。
const saveCanvas = (id, snapshot) =>
  localAgent.saveDraft("canvas", id, snapshot);
function loadCanvas(id) {
  const saved = localAgent.loadDraft("canvas", id);
  if (saved) {
    repairInputs(saved.flows);
    saved.history.forEach(repairInputs);
    if (saved.base) repairInputs(saved.base);
  }
  return saved;
}
function deleteMessages(sessionKey) {
  localAgent.drop(sessionKey);
  const id = getDocumentId(sessionKey);
  const stored = localStore().get(id);
  if (Object.keys(stored).length && localStore().del(id)?.ok === false)
    throw Error("删除对话失败");
  localStorage.removeItem(`ai_agent_history_${sessionKey}`);
}

// 目录只存标题和时间，打开对话时再加载对应消息。旧版单会话沿用原文档。
const directoryId = (key) => "qca_index_" + encodeURIComponent(key);
const writeDirectory = (key, data) =>
  localStore().put(JSON.parse(JSON.stringify(data)), directoryId(key));
function directory(key) {
  const stored = localStore().get(directoryId(key));
  if (Array.isArray(stored.items)) return stored;
  const messages = loadConversation(key);
  const items = messages.length
    ? [
        {
          id: key,
          title: titleOf(messages),
          updatedAt: localStore().get(getDocumentId(key)).updatedAt || 0,
        },
      ]
    : [];
  return { items, active: items[0]?.id || "" };
}
const titleOf = (messages) =>
  messages.find((m) => m.role === "user")?.content?.slice(0, 48) || "对话";
function saveThread(key, id, messages, draft = "") {
  if (!messages.length && !draft && !id) return "";
  const index = directory(key);
  id ||= getUniqueId();
  if (messages.length && !saveConversation(id, messages))
    throw Error("保存对话失败");
  const old = index.items.find((i) => i.id === id);
  const item = {
    id,
    title:
      old?.title ||
      titleOf(messages.length ? messages : [{ role: "user", content: draft }]),
    updatedAt: Date.now(),
    hasMessages: messages.length > 0,
    draft,
  };
  writeDirectory(key, {
    active: id,
    items: [item, ...index.items.filter((i) => i.id !== id)],
  });
  return id;
}
function changeThread(key, id, action, title) {
  const index = directory(key);
  if (action === "select") {
    index.active = id;
    const item = index.items.find((i) => i.id === id);
    if (item) item.viewedAt = Date.now();
  }
  if (action === "rename") {
    const item = index.items.find((i) => i.id === id);
    if (item) item.title = title;
  }
  if (action === "delete") {
    index.items = index.items.filter((i) => i.id !== id);
    if (index.active === id) index.active = "";
    deleteMessages(id);
  }
  if (writeDirectory(key, index)?.ok === false) throw Error("更新对话目录失败");
}
function clearConversation(key) {
  for (const item of directory(key).items) deleteMessages(item.id);
  if (localStore().get(directoryId(key)).items)
    localStore().del(directoryId(key));
}
// 未命名画布共享历史入口，首次保存只迁移当前选中的对话。
function moveCanvasThread(id, code) {
  if (!id || !code) return;
  const source = directory("canvas:new");
  const item = source.items.find((t) => t.id === id);
  if (!item) return;
  const key = "canvas:" + code;
  const target = directory(key);
  if (
    writeDirectory(key, {
      active: id,
      items: [item, ...target.items.filter((t) => t.id !== id)],
    })?.ok === false
  )
    return;
  writeDirectory("canvas:new", {
    active: source.active === id ? "" : source.active,
    items: source.items.filter((t) => t.id !== id),
  });
}
function migrateConversation(oldKey, newKey) {
  if (!oldKey || !newKey || oldKey === newKey) return;
  const source = directory(oldKey);
  if (!source.items.length) return;
  const target = directory(newKey);
  for (const item of source.items) {
    if (item.id === oldKey) {
      const id = getUniqueId();
      localAgent.copy(oldKey, id);
      if (!saveConversation(id, loadConversation(oldKey))) return;
      if (source.active === oldKey) source.active = id;
      item.id = id;
    }
  }
  const result = writeDirectory(newKey, {
    active: source.active,
    items: [...source.items, ...target.items],
  });
  if (result?.ok === false) return;
  deleteMessages(oldKey);
  if (localStore().get(directoryId(oldKey)).items)
    localStore().del(directoryId(oldKey));
}
// 旧目录未标记纯草稿，只在不确定时检查消息文档，不用标题猜测。
function recentConversations(items, limit = 3) {
  const recent = [];
  const lastUse = (item) => Math.max(item.viewedAt || 0, item.updatedAt || 0);
  for (const item of [...items].sort((a, b) => lastUse(b) - lastUse(a))) {
    const hasMessages =
      item.hasMessages ??
      (!item.draft ||
        !!localStore().get(getDocumentId(item.id)).messages?.length);
    if (hasMessages) recent.push(item);
    if (recent.length === limit) break;
  }
  return recent;
}
export const aiConversationStore = {
  loadScript,
  saveScript,
  moveCanvasThread,
  hasCanvas: (id) => !!loadCanvas(id),
  saveCanvas,
  loadCanvas,
  recentConversations,
  directory,
  saveThread,
  changeThread,
  clearConversation,
  loadConversation,
  migrateConversation,
  saveConversation,
};
