import { ref, onBeforeUnmount, toRaw, computed } from "vue";
import { shareFlows } from "../core/passwords";
import { compile } from "../core/compile";

export function useScriptPreview(flows) {
  const json = ref(false),
    texts = ref(["", ""]),
    errors = ref(["", ""]),
    ready = ref(false);
  const error = computed({
    get: () => errors.value[Number(json.value)],
    set: (v) => {
      errors.value[Number(json.value)] = v;
    },
  });
  let worker,
    timer,
    jsonReady = false;
  function stop() {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
  }
  function finish({ code = "", error = "" }) {
    stop();
    texts.value[0] = code;
    errors.value[0] = error;
    ready.value = true;
  }
  // Some hosts disallow file:// workers. Keep the ordinary compiler available there.
  function local() {
    stop();
    try {
      finish({ code: compile(toRaw(flows)) });
    } catch (e) {
      finish({ error: e.message });
    }
  }
  function start() {
    if (ready.value || worker) return;
    try {
      worker = new Worker(
        new URL("../core/preview.worker.js", import.meta.url)
      );
      worker.onmessage = ({ data }) => finish(data);
      worker.onerror = (e) => {
        e.preventDefault();
        local();
      };
      worker.postMessage(toRaw(flows));
      timer = setTimeout(
        () =>
          finish({ error: "生成超时。可切换到流程 JSON，或粘贴脚本导入。" }),
        15000
      );
    } catch {
      local();
    }
  }
  function openJSON() {
    json.value = true;
    if (jsonReady) return;
    try {
      texts.value[1] = JSON.stringify(shareFlows(toRaw(flows)), null, 2);
      jsonReady = true;
    } catch (e) {
      error.value = e.message;
    }
  }
  onBeforeUnmount(stop);
  return { json, texts, error, start, openJSON, ready };
}
