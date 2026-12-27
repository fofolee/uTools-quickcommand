// 桌面组件启用状态与窗口几何仅保存在本机文档中，不跟随云端同步，也与 nativeProfile 隔离。
function defaultHost() {
  return typeof window !== "undefined" ? window.utools : undefined;
}

function docId(host) {
  const nativeId =
    typeof host?.getNativeId === "function" ? host.getNativeId() : "local";
  return `cfg_${nativeId}_widgets`;
}

function normalizeBounds(bounds) {
  if (!bounds || typeof bounds !== "object") return null;
  const { x, y, width, height } = bounds;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}

function readRawDoc(host) {
  if (!host?.db?.get) return null;
  return host.db.get(docId(host)) || null;
}

function readWidgetState(host = defaultHost()) {
  const data = readRawDoc(host)?.data;
  const enabled = Array.isArray(data?.enabled)
    ? [...new Set(data.enabled.filter((code) => typeof code === "string" && code))]
    : [];
  const bounds = {};
  if (data?.bounds && typeof data.bounds === "object") {
    for (const [code, value] of Object.entries(data.bounds)) {
      const normalized = normalizeBounds(value);
      if (normalized) bounds[code] = normalized;
    }
  }
  return { enabled, bounds };
}

function writeWidgetState(state, host = defaultHost()) {
  if (!host?.db?.put) return false;
  const id = docId(host);
  const existing = host.db.get(id);
  const doc = {
    _id: id,
    data: {
      enabled: [...new Set(state.enabled || [])],
      bounds: state.bounds || {},
    },
  };
  if (existing?._rev) doc._rev = existing._rev;
  const result = host.db.put(doc);
  return result?.ok !== false;
}

function getEnabledWidgetCodes(host = defaultHost()) {
  return readWidgetState(host).enabled;
}

function isWidgetEnabled(code, host = defaultHost()) {
  return getEnabledWidgetCodes(host).includes(code);
}

function setWidgetEnabled(code, enabled, host = defaultHost()) {
  if (!code) return false;
  const state = readWidgetState(host);
  const has = state.enabled.includes(code);
  if (enabled && !has) state.enabled.push(code);
  else if (!enabled && has) state.enabled = state.enabled.filter((id) => id !== code);
  else return true;
  return writeWidgetState(state, host);
}

function clearEnabledWidgets(host = defaultHost()) {
  const state = readWidgetState(host);
  if (!state.enabled.length) return true;
  state.enabled = [];
  return writeWidgetState(state, host);
}

function getWidgetBounds(code, host = defaultHost()) {
  if (!code) return null;
  return readWidgetState(host).bounds[code] || null;
}

function setWidgetBounds(code, bounds, host = defaultHost()) {
  const normalized = normalizeBounds(bounds);
  if (!code || !normalized) return false;
  const state = readWidgetState(host);
  state.bounds[code] = normalized;
  return writeWidgetState(state, host);
}

function removeWidgetState(code, host = defaultHost()) {
  if (!code) return false;
  const state = readWidgetState(host);
  const hadEnabled = state.enabled.includes(code);
  const hadBounds = Object.prototype.hasOwnProperty.call(state.bounds, code);
  if (!hadEnabled && !hadBounds) return true;
  state.enabled = state.enabled.filter((id) => id !== code);
  delete state.bounds[code];
  return writeWidgetState(state, host);
}

module.exports = {
  readWidgetState,
  getEnabledWidgetCodes,
  isWidgetEnabled,
  setWidgetEnabled,
  clearEnabledWidgets,
  getWidgetBounds,
  setWidgetBounds,
  removeWidgetState,
};
