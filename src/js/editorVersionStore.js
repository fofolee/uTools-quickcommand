import { dbManager } from "js/utools.js";
import { getUniqueId } from "js/common/uuid.js";

const {
  applyDelta,
  byteLength,
  checksum,
  createDelta,
  getDiffStats,
  shouldCreateSnapshot,
} = require("js/editorVersionUtils.js");

const INDEX_PREFIX = "qcv_";
const SCHEMA_VERSION = 1;
const MAX_VERSIONS = 50;

const localStore = () =>
  (typeof window !== "undefined" && window.qcVersionStore) || {
    get: dbManager.getDB,
    put: dbManager.putDB,
    del: dbManager.delDB,
    all: dbManager.getAll,
  };

const encodeKey = (commandKey) => encodeURIComponent(commandKey);
const getIndexId = (commandKey) => `${INDEX_PREFIX}${encodeKey(commandKey)}`;
const getVersionDocId = (commandKey, versionId) =>
  `${getIndexId(commandKey)}_${versionId}`;

const emptyIndex = (commandKey) => ({
  schemaVersion: SCHEMA_VERSION,
  commandKey,
  headId: null,
  entries: [],
});

function loadIndex(commandKey) {
  const index = localStore().get(getIndexId(commandKey));
  return Array.isArray(index.entries) ? index : emptyIndex(commandKey);
}

function saveIndex(commandKey, index) {
  localStore().put(index, getIndexId(commandKey));
}

function getEntry(index, versionId) {
  return index.entries.find((entry) => entry.id === versionId);
}

function getVersionContent(commandKey, versionId, suppliedIndex) {
  const index = suppliedIndex || loadIndex(commandKey);
  const targetIndex = index.entries.findIndex(
    (entry) => entry.id === versionId
  );
  if (targetIndex < 0) throw new Error("指定版本不存在");

  let snapshotIndex = targetIndex;
  while (
    snapshotIndex >= 0 &&
    index.entries[snapshotIndex].kind !== "snapshot"
  ) {
    snapshotIndex -= 1;
  }
  if (snapshotIndex < 0) throw new Error("版本链缺少基础快照");

  const snapshotEntry = index.entries[snapshotIndex];
  const snapshot = localStore().get(snapshotEntry.docId);
  let content = snapshot.content;
  if (typeof content !== "string") throw new Error("版本快照已损坏");

  for (let cursor = snapshotIndex + 1; cursor <= targetIndex; cursor += 1) {
    const entry = index.entries[cursor];
    const document = localStore().get(entry.docId);
    content =
      entry.kind === "snapshot"
        ? document.content
        : applyDelta(content, document.patch);
  }

  const target = index.entries[targetIndex];
  if (checksum(content) !== target.checksum) {
    throw new Error("版本内容校验失败");
  }
  return content;
}

function materializeEntry(commandKey, index, entryIndex) {
  const entry = index.entries[entryIndex];
  if (!entry || entry.kind === "snapshot") return;
  const content = getVersionContent(commandKey, entry.id, index);
  localStore().put({ kind: "snapshot", content }, entry.docId);
  entry.kind = "snapshot";
  entry.parentId = null;
  entry.bytes = byteLength(content);
}

function pruneVersions(commandKey, index) {
  if (index.entries.length <= MAX_VERSIONS) return;
  const removeCount = index.entries.length - MAX_VERSIONS;
  materializeEntry(commandKey, index, removeCount);
  const removed = index.entries.splice(0, removeCount);
  removed.forEach((entry) => localStore().del(entry.docId));
  if (index.entries[0]) index.entries[0].parentId = null;
}

function appendVersion(
  commandKey,
  {
    content = "",
    program = "quickcommand",
    source = "manual",
    label = "",
    timestamp = Date.now(),
    metadata = {},
  }
) {
  const index = loadIndex(commandKey);
  const head = index.entries[index.entries.length - 1];
  let previousContent = "";
  let forceSnapshot = !head;
  if (head) {
    try {
      previousContent = getVersionContent(commandKey, head.id, index);
    } catch {
      // 本机版本链缺失或损坏时，重新打基线快照，不阻塞继续保存。
      previousContent = "";
      forceSnapshot = true;
    }
  }
  if (
    head &&
    !forceSnapshot &&
    previousContent === content &&
    head.program === program
  ) {
    return { saved: false, version: head };
  }

  const delta = createDelta(previousContent, content);
  const snapshot =
    forceSnapshot || shouldCreateSnapshot(index.entries, delta, content);
  const id = `v${timestamp.toString(36)}_${getUniqueId({ short: true })}`;
  const docId = getVersionDocId(commandKey, id);
  const document = snapshot
    ? { kind: "snapshot", content }
    : { kind: "delta", patch: delta };
  localStore().put(document, docId);

  const entry = {
    id,
    parentId: head?.id || null,
    docId,
    timestamp,
    program,
    source,
    label,
    kind: snapshot ? "snapshot" : "delta",
    checksum: checksum(content),
    bytes: byteLength(snapshot ? content : delta),
    stats: getDiffStats(previousContent, content),
    metadata,
  };
  index.entries.push(entry);
  index.headId = id;
  pruneVersions(commandKey, index);
  saveIndex(commandKey, index);
  return { saved: true, version: entry };
}

function listVersions(commandKey) {
  return [...loadIndex(commandKey).entries].reverse();
}

function compareVersion(commandKey, versionId, compareContent) {
  const index = loadIndex(commandKey);
  const entry = getEntry(index, versionId);
  if (!entry) throw new Error("指定版本不存在");
  const content = getVersionContent(commandKey, versionId, index);
  let baseContent = compareContent;
  if (typeof baseContent !== "string") {
    baseContent = entry.parentId
      ? getVersionContent(commandKey, entry.parentId, index)
      : "";
  }
  return {
    oldContent: baseContent,
    newContent: content,
    stats: getDiffStats(baseContent, content),
  };
}

function restoreVersion(commandKey, versionId) {
  const index = loadIndex(commandKey);
  const target = getEntry(index, versionId);
  if (!target) throw new Error("指定版本不存在");
  const content = getVersionContent(commandKey, versionId, index);
  const result = appendVersion(commandKey, {
    content,
    program: target.program,
    source: "restore",
    label: `恢复自 ${versionId.slice(0, 10)}`,
    metadata: { restoredFrom: versionId },
  });
  return { ...result, content, program: target.program };
}

function clearVersions(commandKey) {
  const index = loadIndex(commandKey);
  const documentPrefix = `${getIndexId(commandKey)}_`;
  localStore()
    .all(documentPrefix)
    .forEach((document) => {
      localStore().del(document._id);
    });
  if (index.entries.length) localStore().del(getIndexId(commandKey));
}

function migrateCommandKey(oldKey, newKey) {
  if (!oldKey || !newKey || oldKey === newKey) return;
  const oldIndex = loadIndex(oldKey);
  if (!oldIndex.entries.length) return;
  const newIndex = loadIndex(newKey);

  oldIndex.entries.forEach((entry) => {
    appendVersion(newKey, {
      content: getVersionContent(oldKey, entry.id, oldIndex),
      program: entry.program,
      source: entry.source,
      label: entry.label,
      timestamp: entry.timestamp,
      metadata: entry.metadata,
    });
  });
  clearVersions(oldKey);
  if (newIndex.entries.length) {
    // appendVersion 已将旧草稿链追加到既有正式链之后。
    saveIndex(newKey, loadIndex(newKey));
  }
}

function migrateLegacyHistory(commandKey) {
  const prefix = `editor_history_${commandKey}_`;
  const legacy = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    try {
      legacy.push({ key, ...JSON.parse(localStorage.getItem(key)) });
    } catch (error) {
      console.error("Failed to migrate editor history:", error);
    }
  }
  legacy
    .sort((a, b) => a.timestamp - b.timestamp)
    .forEach((item) => {
      appendVersion(commandKey, {
        content: item.content || "",
        program: item.program,
        source: "legacy",
        label: "旧历史记录",
        timestamp: item.timestamp,
      });
    });
  legacy.forEach((item) => localStorage.removeItem(item.key));
  return legacy.length;
}

export const editorVersionStore = {
  appendVersion,
  clearVersions,
  compareVersion,
  getVersionContent,
  listVersions,
  loadIndex,
  migrateCommandKey,
  migrateLegacyHistory,
  restoreVersion,
};
