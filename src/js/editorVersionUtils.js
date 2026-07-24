const { applyPatch, createPatch, diffLines } = require("diff");

const byteLength = (value) => new Blob([value || ""]).size;

function checksum(content) {
  let hash = 2166136261;
  for (let index = 0; index < content.length; index += 1) {
    hash ^= content.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function createDelta(oldContent, newContent) {
  return createPatch("script", oldContent, newContent, "", "", {
    context: 3,
  });
}

function applyDelta(content, patch) {
  const result = applyPatch(content, patch);
  if (result === false) throw new Error("版本增量无法应用，数据可能已损坏");
  return result;
}

function getDiffStats(oldContent, newContent) {
  return diffLines(oldContent, newContent).reduce(
    (stats, part) => {
      const lineCount = part.count || 0;
      if (part.added) stats.added += lineCount;
      if (part.removed) stats.removed += lineCount;
      return stats;
    },
    { added: 0, removed: 0 }
  );
}

function getDiffParts(oldContent, newContent) {
  return diffLines(oldContent || "", newContent || "").map((part) => ({
    value: part.value,
    added: Boolean(part.added),
    removed: Boolean(part.removed),
    count: part.count || 0,
  }));
}

function shouldCreateSnapshot(entries, delta, content) {
  if (!entries.length) return true;
  const sinceSnapshot = [...entries]
    .reverse()
    .findIndex((entry) => entry.kind === "snapshot");
  if (sinceSnapshot < 0 || sinceSnapshot >= 9) return true;
  return byteLength(delta) >= Math.max(byteLength(content) * 0.85, 1024);
}

module.exports = {
  applyDelta,
  byteLength,
  checksum,
  createDelta,
  getDiffParts,
  getDiffStats,
  shouldCreateSnapshot,
};
