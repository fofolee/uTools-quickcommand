// 统一封装 usr_ 前缀用户数据读写，供主窗口、quickcommand.js 与桌面组件共用。
const DB_PREFIX = "usr_";

function createUserData(host) {
  const getNativeId = () =>
    typeof host?.getNativeId === "function" ? host.getNativeId() : "local";

  const readData = (id) => {
    const doc = host.db.get(DB_PREFIX + id);
    return doc?.data ? { doc, data: { ...doc.data } } : { doc: null, data: {} };
  };

  return {
    put(value, id, isNative = true) {
      const nativeId = getNativeId();
      const { doc, data } = readData(id);
      if (isNative) {
        data[nativeId] = value;
      } else {
        data.common = value;
        delete data[nativeId];
      }
      const key = DB_PREFIX + id;
      const payload = doc?._rev
        ? { _id: key, data, _rev: doc._rev }
        : { _id: key, data };
      return !!host.db.put(payload)?.ok;
    },
    get(id) {
      const nativeId = getNativeId();
      const { data } = readData(id);
      return Object.prototype.hasOwnProperty.call(data, nativeId)
        ? data[nativeId]
        : data.common;
    },
    del(id) {
      return !!host.db.remove(DB_PREFIX + id)?.ok;
    },
    all() {
      const nativeId = getNativeId();
      return host.db.allDocs(DB_PREFIX).map((item) => {
        const raw = item.data || {};
        const isNative = Object.prototype.hasOwnProperty.call(raw, nativeId);
        return {
          id: item._id.slice(DB_PREFIX.length),
          value: isNative ? raw[nativeId] : raw.common,
          isNative,
        };
      });
    },
  };
}

module.exports = {
  createUserData,
};
