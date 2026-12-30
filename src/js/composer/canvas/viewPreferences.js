import { reactive, watch } from "vue";
import { dbManager } from "js/utools";

const key = "qc:canvasView";
const saved = dbManager.getStorage(key);
export const view = reactive({
  auto: true,
  dense: false,
  vertical: null,
  zoom: null,
  ...saved,
});
if (!saved && localStorage.getItem("qc:compactLayout") === "true") {
  view.dense = true;
  dbManager.setStorage(key, { ...view });
}
watch(view, () => dbManager.setStorage(key, { ...view }), { flush: "sync" });
