import { ref } from "vue";

const key = "qc:recentNodes";
export const recent = ref([]);
try {
  const stored = JSON.parse(localStorage.getItem(key));
  if (Array.isArray(stored)) recent.value = stored.slice(0, 5);
} catch {
  // 本地记录不可用时仍可使用当前会话。
}

export function recordNode(id) {
  if (id.startsWith("#")) return;
  recent.value = [id, ...recent.value.filter((x) => x !== id)].slice(0, 5);
  try {
    localStorage.setItem(key, JSON.stringify(recent.value));
  } catch {
    // 存储空间不足不能阻断插入。
  }
}
