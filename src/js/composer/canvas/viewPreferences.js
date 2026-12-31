import { reactive, watch } from "vue";
import { dbManager } from "js/utools";

const key = "qc:canvasView";
const saved = dbManager.getStorage(key);
export const view = reactive({
  auto: true,
  dense: !saved && localStorage.getItem("qc:compactLayout") === "true",
  outline: false,
  vertical: null,
  zoom: null,
  ...saved,
});
watch(view, () => dbManager.setStorage(key, { ...view }), { flush: "sync" });
