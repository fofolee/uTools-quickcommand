import { ref } from "vue";

const storageKey = "qc:commonNodes";
const halfLife = 30 * 86400000;
const valid = (id) =>
  typeof id === "string" && id.length > 0 && !id.startsWith("#");

function read() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(stored?.pins) && Array.isArray(stored?.usage)) {
      return {
        pins: [...new Set(stored.pins.filter(valid))],
        usage: stored.usage.filter(
          (row) =>
            valid(row?.id) &&
            Number.isFinite(row.at) &&
            Number.isFinite(row.score) &&
            row.score > 0
        ),
      };
    }
    // Earlier versions kept up to five IDs, newest first, without counts.
    const recent = JSON.parse(localStorage.getItem("qc:recentNodes"));
    if (Array.isArray(recent)) {
      const at = Date.now();
      return {
        pins: [],
        usage: [...new Set(recent.filter(valid))]
          .slice(0, 5)
          .map((id) => ({ id, at, score: 1 })),
      };
    }
  } catch {}
  return { pins: [], usage: [] };
}
const state = ref(read());
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === storageKey || e.key === null) state.value = read();
  });
}
function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state.value));
  } catch {
    // 存储空间不足时仍保留当前会话。
  }
}
function weight(row, now) {
  return row.score * 2 ** (-Math.max(0, now - row.at) / halfLife);
}
export function recordNode(id) {
  if (!valid(id)) return;
  const now = Date.now();
  const usage = state.value.usage;
  const index = usage.findIndex((row) => row.id === id);
  const score = index < 0 ? 0 : weight(usage.splice(index, 1)[0], now);
  usage.unshift({ id, at: now, score: score + 1 });
  save();
}

export function isPinned(id) {
  return state.value.pins.includes(id);
}
export function togglePin(id) {
  if (!valid(id)) return;
  const pins = state.value.pins;
  if (isPinned(id)) pins.splice(pins.indexOf(id), 1);
  else pins.push(id);
  save();
}
export function reorderPin(id, target) {
  const pins = state.value.pins;
  const from = pins.indexOf(id),
    to = pins.indexOf(target);
  if (from < 0 || to < 0 || from === to) return;
  pins.splice(from, 1);
  pins.splice(to, 0, id);
  save();
}

export function commonNodes(index, now = Date.now()) {
  const selected = new Set(state.value.pins.filter((id) => index.has(id)));
  const candidates = state.value.usage.filter(
    (row) => index.has(row.id) && !selected.has(row.id)
  );
  const recent = candidates.splice(0, 2);
  candidates.sort((a, b) => weight(b, now) - weight(a, now));
  for (const { id } of [...recent, ...candidates]) {
    if (selected.size >= 6) break;
    selected.add(id);
  }
  return Array.from(selected, (id) => index.get(id));
}
