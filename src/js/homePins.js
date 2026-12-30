import { ref } from "vue";
import { dbManager } from "js/utools";
const key = "qc:homePins";
function saved() {
  let pins = dbManager.getStorage(key);
  if (!Array.isArray(pins)) {
    try {
      pins = JSON.parse(localStorage.getItem(key));
    } catch {
      return [];
    }
    if (!Array.isArray(pins)) return [];
    pins = [...new Set(pins.filter((id) => /^(cmd|node):/.test(id)))];
    dbManager.setStorage(key, pins);
  }
  return pins;
}
export const homePins = ref(saved());
export function toggleHomePin(id) {
  const next = homePins.value.includes(id)
    ? homePins.value.filter((k) => k !== id)
    : [...homePins.value, id];
  dbManager.setStorage(key, next);
  homePins.value = next;
}
