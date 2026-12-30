// One transport per single-use renderer. IPC already clones structured values;
// V8 also preserves Buffer, bigint, Date, Map and cycles across Electron worlds.
const { serialize, deserialize } = require("v8");
const { MAIN_WINDOW_UI_APIS, DIALOG_APIS } = require("../quickcommand/profile");
const dialogs = new Set(DIALOG_APIS);
const ui = new Set([...MAIN_WINDOW_UI_APIS, "showMessageBox", "askAI"]);
const windowMethods = new Set([
  "hideMainWindow",
  "showMainWindow",
  "outPlugin",
  "setExpendHeight",
  "setSubInput",
  "removeSubInput",
  "setSubInputValue",
  "subInputFocus",
  "subInputSelect",
  "hideMainWindowPasteText",
  "hideMainWindowPasteImage",
  "hideMainWindowPasteFile",
  "hideMainWindowTypeString",
]);

function encode(value) {
  try {
    return serialize(value);
  } catch {
    // Vue reactive proxies, functions in selection results and native objects.
    const seen = new WeakMap();
    function plain(v) {
      if (typeof v === "function" || typeof v === "symbol") return String(v);
      if (
        !v ||
        typeof v !== "object" ||
        ArrayBuffer.isView(v) ||
        v instanceof Date ||
        v instanceof Error
      )
        return v;
      if (seen.has(v)) return seen.get(v);
      const result = Array.isArray(v) ? [] : Object.create(null);
      seen.set(v, result);
      for (const k of Object.keys(v)) result[k] = plain(v[k]);
      return result;
    }
    return serialize(plain(value));
  }
}

function channel(ipc, peer, id, receive) {
  const name = "qc-run-" + id;
  function listen(event, type, bytes) {
    if (event.senderId === peer) receive(type, deserialize(bytes));
  }
  ipc.on(name, listen);
  return {
    send(type, data) {
      ipc.sendTo(peer, name, type, encode(data));
    },
    close() {
      ipc.removeListener(name, listen);
    },
  };
}
module.exports = { ui, windowMethods, dialogs, channel, encode };
