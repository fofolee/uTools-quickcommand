import { dbManager } from "js/utools.js";

const PREFIX = "qca_";
const {
  sanitizeConversationMessage,
} = require("js/aiConversationUtils.js");
const getDocumentId = (sessionKey) =>
  `${PREFIX}${encodeURIComponent(sessionKey)}`;

function saveConversation(sessionKey, messages) {
  const sanitized = messages
    .map(sanitizeConversationMessage)
    .filter(Boolean)
    .slice(-60);
  if (!sanitized.length) {
    clearConversation(sessionKey);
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
    dbManager.putDB(document, getDocumentId(sessionKey));
    return true;
  } catch (error) {
    console.error("Failed to save AI conversation:", error);
    return false;
  }
}

function loadConversation(sessionKey) {
  const id = getDocumentId(sessionKey);
  const stored = dbManager.getDB(id);
  if (Array.isArray(stored.messages)) return stored.messages;

  const legacyKey = `ai_agent_history_${sessionKey}`;
  const legacy = localStorage.getItem(legacyKey);
  if (!legacy) return [];
  try {
    const messages = JSON.parse(legacy);
    saveConversation(sessionKey, messages);
    localStorage.removeItem(legacyKey);
    return messages;
  } catch (error) {
    console.error("Failed to migrate AI conversation:", error);
    return [];
  }
}

function clearConversation(sessionKey) {
  const id = getDocumentId(sessionKey);
  const stored = dbManager.getDB(id);
  if (Object.keys(stored).length) dbManager.delDB(id);
  localStorage.removeItem(`ai_agent_history_${sessionKey}`);
}

function migrateConversation(oldKey, newKey) {
  if (!oldKey || !newKey || oldKey === newKey) return;
  const oldMessages = loadConversation(oldKey);
  if (!oldMessages.length) return;
  const newMessages = loadConversation(newKey);
  saveConversation(newKey, [...newMessages, ...oldMessages]);
  clearConversation(oldKey);
}

export const aiConversationStore = {
  clearConversation,
  loadConversation,
  migrateConversation,
  saveConversation,
};
